import { createContext, useContext, useMemo, useState, type ReactNode } from "react"
import { Atom, Result, useAtomSet, useAtomValue } from "@effect-atom/atom-react"
import { Effect, Option } from "effect"
import { FetchHttpClient, type HttpClient } from "@effect/platform"
import { readRemoteAccess, signInRemotely, signOutRemotely, type InvalidServiceResponse, type ServiceUnavailable, type SignInFailure } from "@magnitudedev/sdk"
import { MagnitudeMark } from "./components/magnitude-mark"
import { ErrorNotice } from "./components/error-notice"
import { ConfirmDialog } from "./components/confirm-dialog"
import { Button } from "./components/ui/button"
import { Input } from "./components/ui/input"
import { t } from "./i18n/language-store"

/**
 * How this window reaches its service. `canSignIn` is true for a browser, which may be on another
 * device; `remote` is true once that browser is signed in from another device.
 */
export interface RemoteAccess {
  readonly origin: string
  readonly canSignIn: boolean
  readonly remote: boolean
}

const RemoteAccessContext = createContext<RemoteAccess>({ origin: "", canSignIn: false, remote: false })

export function RemoteAccessProvider({ access, children }: { access: RemoteAccess; children: ReactNode }) {
  return <RemoteAccessContext.Provider value={access}>{children}</RemoteAccessContext.Provider>
}

export const useRemoteAccess = (): RemoteAccess => useContext(RemoteAccessContext)

const withFetch = <A, E>(effect: Effect.Effect<A, E, HttpClient.HttpClient>) => effect.pipe(Effect.provide(FetchHttpClient.layer))

/** Whether the service now asks this browser to sign in, as it does after it restarts. */
export const signInRequired = (origin: string) => withFetch(readRemoteAccess(origin)).pipe(
  Effect.map(status => status._tag === "SignInRequired"),
  Effect.orElseSucceed(() => false),
)

/** Reloading starts the window again, which asks for the key when the service requires it. */
export const restartWindow = Effect.sync(() => window.location.reload())

export const signOut = (origin: string) => withFetch(signOutRemotely(origin)).pipe(Effect.zipRight(restartWindow))

type SignInError = SignInFailure | ServiceUnavailable | InvalidServiceResponse

const failureMessage = (failure: Option.Option<SignInError>) => {
  const tt = t().remote
  const value = Option.getOrUndefined(failure)
  if (value?._tag === "SignInThrottled") {
    const wait = value.retryAfterSeconds === 1 ? tt.waitSecond : tt.waitSeconds.replace("{seconds}", String(value.retryAfterSeconds))
    return { title: tt.tooManyAttempts, description: tt.tryAgainAfterWait.replace("{wait}", wait) }
  }
  if (value?._tag !== "SignInRefused") return { title: tt.cantReach, description: tt.cantReachDesc }
  switch (value.reason) {
    case "WrongKey": return { title: tt.wrongKey, description: tt.wrongKeyDesc }
    case "NoKey": return { title: tt.noKey, description: tt.noKeyDesc }
    case "NetworkAccessOff": return { title: tt.networkOff, description: tt.networkOffDesc }
    case "CrossOrigin": return { title: tt.couldntSignIn, description: tt.couldntSignInDesc }
  }
}

/** The page a browser on another device shows until it signs in with the Network access key. */
export function SignIn({ origin, keyConfigured, onSignedIn }: { origin: string; keyConfigured: boolean; onSignedIn: () => void }) {
  const [key, setKey] = useState("")
  const action = useMemo(() => Atom.fn((value: string) => withFetch(signInRemotely(origin, value)).pipe(Effect.tap(() => Effect.sync(onSignedIn)))), [origin, onSignedIn])
  const submit = useAtomSet(action)
  const result = useAtomValue(action)
  const error = Result.isFailure(result) && !result.waiting ? failureMessage(Result.error(result)) : undefined
  return <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-10 text-slate-900 dark:bg-slate-925 dark:text-slate-100">
    <div className="w-full max-w-sm">
      <div className="mb-6 flex items-center gap-2.5"><MagnitudeMark className="size-8" /><span className="font-heading text-lg font-semibold">ModelDock</span></div>
      <form className="rounded-lg border border-slate-300 bg-white p-6 dark:border-slate-750 dark:bg-slate-850" onSubmit={event => { event.preventDefault(); if (key.trim()) submit(key.trim()) }}>
        <h1 className="font-heading text-xl font-semibold tracking-tight">{t().remote.signIn}</h1>
        {keyConfigured ? <>
          <p className="mt-2 text-sm text-slate-500">{t().remote.signInIntro}</p>
          <label className="mt-5 block text-sm font-medium" htmlFor="network-access-key">{t().remote.networkAccessKey}</label>
          <Input id="network-access-key" type="password" autoComplete="current-password" autoFocus spellCheck={false} value={key} onChange={event => setKey(event.target.value)} className="mt-1.5 font-mono" />
          {error && <ErrorNotice className="mt-4" title={error.title} description={error.description} />}
          <Button type="submit" className="mt-5 w-full" disabled={!key.trim() || result.waiting}>{t().remote.signIn}</Button>
        </> : <ErrorNotice className="mt-4" title={t().remote.noKey} description={t().remote.noKeyReload} />}
      </form>
    </div>
  </main>
}

/** When the browser loses its connection, find out whether the service now needs a sign-in. */
export function useSignInRecheck(): Effect.Effect<boolean> {
  const access = useRemoteAccess()
  return useMemo(() => access.canSignIn
    ? signInRequired(access.origin).pipe(Effect.tap(required => required ? restartWindow : Effect.void))
    : Effect.succeed(false), [access])
}

export type DisconnectWarning = "TurnOffNetworkAccess" | "RegenerateKey" | "StopRequiringKey" | "ChangeAddress" | "Restart"

const warnings = (): Record<DisconnectWarning, { title: string; description: string; confirmLabel: string }> => {
  const tt = t().remote
  return {
    TurnOffNetworkAccess: { title: tt.turnOffTitle, description: tt.turnOffDesc, confirmLabel: tt.turnOff },
    RegenerateKey: { title: tt.regenerateTitle, description: tt.regenerateDesc, confirmLabel: tt.regenerate },
    StopRequiringKey: { title: tt.stopRequireTitle, description: tt.stopRequireDesc, confirmLabel: tt.stopRequire },
    ChangeAddress: { title: tt.changeAddressTitle, description: tt.changeAddressDesc, confirmLabel: tt.changeAddress },
    Restart: { title: tt.restartTitle, description: tt.restartDesc, confirmLabel: tt.restart },
  }
}

/**
 * Runs an action that can cut this browser off. From another device it first asks in an
 * AlertDialog; on the server's own machine it runs at once.
 */
export function useDisconnectWarning(): { readonly warn: (warning: DisconnectWarning, action: () => void) => void; readonly dialog: ReactNode } {
  const { remote } = useRemoteAccess()
  const [pending, setPending] = useState<{ warning: DisconnectWarning; action: () => void } | null>(null)
  const copy = pending === null ? null : warnings()[pending.warning]
  return {
    warn: (warning, action) => remote ? setPending({ warning, action }) : action(),
    dialog: copy && <ConfirmDialog open onOpenChange={open => { if (!open) setPending(null) }} title={copy.title} description={copy.description}
      confirmLabel={copy.confirmLabel} onConfirm={() => { const action = pending?.action; setPending(null); action?.() }} />,
  }
}

/** The viewer's operating system, for commands they run on this device rather than the server. */
export const viewerPlatform = (): "win32" | "darwin" | "linux" => /Windows/i.test(navigator.userAgent) ? "win32" : /Mac/i.test(navigator.userAgent) ? "darwin" : "linux"
