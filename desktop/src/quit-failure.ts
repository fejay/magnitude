import type { MessageBoxOptions, MessageBoxReturnValue } from "electron"
import { Duration, Effect, Option } from "effect"
import type { QuitFailureDecision } from "@magnitudedev/client-common/application/contracts"

/** A window that is reloading, crashed or wedged cannot answer, so its question is not waited on indefinitely. */
export const QUIT_DECISION_LIMIT = Duration.seconds(30)

/** The native fallback, used only when no window exists to show the app's own dialog. */
export const nativeQuitFailureDecision = (showDialog: (options: MessageBoxOptions) => Promise<MessageBoxReturnValue>) =>
  Effect.tryPromise(() => showDialog({
    type: "warning",
    title: "ModelDock could not finish quitting",
    message: "Background processes could not be confirmed stopped.",
    detail: "Retry Quit tries to stop background work again. Force Quit closes ModelDock even though some background processes may still be running.",
    buttons: ["Keep ModelDock Open", "Retry Quit", "Force Quit"],
    defaultId: 1,
    cancelId: 0,
    noLink: true,
  })).pipe(Effect.map(({ response }): QuitFailureDecision => response === 2 ? "ForceQuit" : response === 1 ? "RetryQuit" : "KeepOpen"))

/**
 * Asks a person why cleanup failed: in the app when a window can ask, natively otherwise. An in-app question the
 * renderer does not answer — a reload, a wedged page, a window whose subscription never attached — is handed to the
 * native dialog, so a failed quit always reaches a decision instead of waiting on a window forever.
 */
export const answerQuitFailure = (options: {
  /** The app's own question, absent when no window can show it. */
  readonly askApp: Option.Option<Effect.Effect<QuitFailureDecision, unknown>>
  readonly askNative: Effect.Effect<QuitFailureDecision, unknown>
  readonly limit?: Duration.DurationInput
}) => Option.match(options.askApp, {
  onNone: () => options.askNative,
  onSome: askApp => askApp.pipe(
    Effect.timeoutOption(options.limit ?? QUIT_DECISION_LIMIT),
    Effect.flatMap(Option.match({
      onNone: () => Effect.logWarning("The app did not answer the quit question; asking natively").pipe(Effect.zipRight(options.askNative)),
      onSome: Effect.succeed,
    })),
    Effect.catchAll(error => Effect.logWarning(error).pipe(Effect.zipRight(options.askNative))),
  ),
})

/** A failed cleanup keeps ownership unless the user explicitly accepts an unproven exit. */
export const resolveQuitFailure = (message: string, host: {
  readonly decide: Effect.Effect<QuitFailureDecision, unknown>
  readonly forceQuit: () => void
}) => Effect.logError(message).pipe(Effect.zipRight(host.decide),
  Effect.flatMap(decision => decision === "ForceQuit"
    ? Effect.sync(() => { host.forceQuit(); return false })
    : Effect.succeed(decision === "RetryQuit")),
  Effect.catchAll(error => Effect.logError(error).pipe(Effect.as(false))),
)
