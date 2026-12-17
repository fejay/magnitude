import { Atom, Registry, Result } from "@effect-atom/atom-react"
import { Context, Effect, Layer, Option, Stream } from "effect"
import { Mutation } from "@magnitudedev/effect-query"
import { localModelResidency, type LocalModelsState, type ModelId, type ModelResidency } from "@magnitudedev/sdk"
import type { AppearancePreference, LanguagePreference } from "@magnitudedev/sdk/desktop-host"
import { LocalModels } from "../local-models/service"
import { ClientEffectQuery } from "../state/client-effect-query"
import { formatLocalModelDisplayName } from "../utils/model-presentation"
import { formatModelMemory, isMeasuredModelLoadStage } from "../utils/model-load"
import { ApplicationHost, ApplicationHostFailed } from "./host"
import { ApplicationRouter } from "./router"
import { landingPage, readyToChat } from "./landing"
import type { AddModelRequest, ApplicationPage, HostNotice, QuitFailureDecision } from "./contracts"
import { ModelTrayModelState, ModelTrayPresentation, ModelTrayStatus } from "./contracts"

export { AddModelRequest, ApplicationPage, type MainPage, HostAction, HostNotice, QuitFailureDecision, ModelTrayDetail, ModelTrayModelState, ModelTrayPhase, ModelTrayPresentation, ModelTrayStatus } from "./contracts"

export const activeLocalModel = (models: LocalModelsState) => {
  for (const model of models.models) {
    const residency = Option.getOrUndefined(localModelResidency(model))
    if (residency && residency._tag !== "Unloaded" && residency._tag !== "Stopped" && residency._tag !== "Failed") {
      return Option.some({ model, residency })
    }
  }
  return Option.none()
}
const modelTrayStatus = (
  model: string,
  residency: Exclude<ModelResidency, { readonly _tag: "Unloaded" | "Stopped" | "Failed" }>,
): typeof ModelTrayStatus.Type => {
  switch (residency._tag) {
    case "Requested": return { _tag: "Active", model, phase: { _tag: "Load", stage: "preparing" }, detail: { _tag: "Working" } }
    case "Loading": return {
      _tag: "Active",
      model,
      phase: { _tag: "Load", stage: residency.stage },
      detail: isMeasuredModelLoadStage(residency.stage)
        ? { _tag: "Progress", fraction: residency.fraction }
        : { _tag: "Working" },
    }
    case "Ready": return { _tag: "Active", model, phase: { _tag: "Loaded" }, detail: { _tag: "Memory", text: formatModelMemory(residency.allocation) } }
    case "Stopping": return { _tag: "Active", model, phase: { _tag: "Stopping" }, detail: { _tag: "Working" } }
  }
}
/** What the tray sends changes only when this changes, so an unchanged line is never rebuilt. */
const trayStateKey = (state: typeof ModelTrayModelState.Type): string => {
  switch (state._tag) {
    case "Active": {
      const phase = state.phase._tag === "Load" ? `Load:${state.phase.stage}` : state.phase._tag
      const detail = state.detail._tag === "Progress" ? `Progress:${state.detail.fraction}`
        : state.detail._tag === "Memory" ? `Memory:${state.detail.text}` : "Working"
      return `Active|${state.model}|${phase}|${detail}`
    }
    default: return state._tag
  }
}
export const modelTrayPresentation = (models: LocalModelsState): typeof ModelTrayPresentation.Type => {
  const active = activeLocalModel(models)
  if (Option.isSome(active)) {
    return { state: modelTrayStatus(formatLocalModelDisplayName(active.value.model), active.value.residency), canStop: true }
  }
  return {
    // Before the first answer about this computer's models, the tray says it is still reading.
    state: models.models.length === 0 && !models.preparation.assessment.complete ? { _tag: "Reading" } : { _tag: "Empty" },
    canStop: false,
  }
}

const unavailable = new ApplicationHostFailed({ message: "This action isn't available here." })

const makeApplicationSession = Effect.gen(function* () {
  const registry = yield* Registry.AtomRegistry
  const host = yield* ApplicationHost
  const router = yield* ApplicationRouter
  const models = yield* LocalModels
  const effectQuery = yield* ClientEffectQuery
  const provideRegistry = Effect.provideService(Registry.AtomRegistry, registry)
  const onboarding = effectQuery.Configuration.GetOnboarding({})
  // Once the service reports Pending, keep onboarding visible for this session until the user
  // finishes or skips it, while persisting Completed immediately so future launches don't reopen it.
  const onboardingDismissed = Atom.keepAlive(Atom.make(false))
  const onboardingShown = Atom.keepAlive(Atom.make(false))
  const onboardingPending = Atom.keepAlive(Atom.make((get): Option.Option<boolean> => {
    if (get(onboardingDismissed)) return Option.some(false)
    if (get(onboardingShown)) return Option.some(true)
    const state = get(onboarding).result
    if (Result.isInitial(state)) return Option.none()
    if (!Result.isSuccess(state) || state.value.onboarding !== "Pending") return Option.some(false)
    return Option.some(true)
  }))
  yield* Registry.toStream(registry, onboarding).pipe(
    Stream.filter((entry) => Result.isSuccess(entry.result) && entry.result.value.onboarding === "Pending"),
    Stream.take(1),
    Stream.runForEach(() => Effect.sync(() => registry.set(onboardingShown, true)).pipe(
      Effect.zipRight(Mutation.execute(effectQuery.Configuration.CompleteOnboarding, {}).pipe(provideRegistry, Effect.ignore)),
    )),
    Effect.forkScoped,
  )
  const navigate = router.navigate
  const landing = (result: Result.Result<LocalModelsState, unknown>) => Result.isSuccess(result) ? landingPage(result.value) : Option.none()
  // The app opens on the page the first full answer about this computer's models calls for, unless it has moved on.
  yield* Registry.toStream(registry, models.state).pipe(
    Stream.filterMap(landing),
    Stream.take(1),
    Stream.runForEach(router.land),
    Effect.forkScoped,
  )
  // The model onboarding's download fetches: once it is ready it is loaded and Chat opens, so onboarding ends in a chat.
  const onboardingDownload = Atom.keepAlive(Atom.make(Option.none<ModelId>()))
  type OnboardingCompletion =
    | Option.Option<ModelId>
    | { readonly download: Option.Option<ModelId>; readonly destination: "models" | "explore" }

  const completeOnboarding = Atom.keepAlive(Atom.fn((completion: OnboardingCompletion) => {
    const download = Option.isOption(completion) ? completion : completion.download
    const destination = Option.isOption(completion) ? undefined : completion.destination
    return Effect.sync(() => {
      registry.set(onboardingDismissed, true)
      registry.set(onboardingDownload, download)
    }).pipe(
      Effect.zipRight(Effect.suspend(() => destination === "explore"
        ? requestAddModel({ _tag: "Search", query: "" })
        : destination === "models"
          ? navigate("models")
          : navigate(Option.getOrElse(landing(registry.get(models.state)), (): ApplicationPage => "chat")))),
      Effect.zipRight(Mutation.execute(effectQuery.Configuration.CompleteOnboarding, {}).pipe(provideRegistry, Effect.ignore)),
    )
  }))
  yield* Registry.toStream(registry, onboardingDownload).pipe(
    Stream.filterMap((download) => download),
    Stream.flatMap((modelId) => Registry.toStream(registry, models.state).pipe(
      Stream.filterMap((result): Option.Option<boolean> => {
        if (!Result.isSuccess(result)) return Option.none()
        const model = result.value.models.find((candidate) => candidate.modelId === modelId)
        // Ready, it is loaded; gone (cancelled) or failed, onboarding has nothing more to do.
        return model === undefined || model.acquisitionState._tag === "InstallFailed" ? Option.some(false)
          : readyToChat(model) ? Option.some(true) : Option.none()
      }),
      Stream.take(1),
      Stream.mapEffect((ready) => Effect.sync(() => registry.set(onboardingDownload, Option.none())).pipe(
        Effect.zipRight(ready ? models.load(modelId).pipe(Effect.zipRight(navigate("chat")), Effect.catchAll(Effect.logError)) : Effect.void))),
    ), { switch: true }),
    Stream.runDrain,
    Effect.forkScoped,
  )
  const notices = Atom.keepAlive(Atom.make<ReadonlyArray<HostNotice>>([]))
  const dismissNotice = (notice: HostNotice) => Effect.sync(() => registry.set(notices, registry.get(notices).filter(entry => entry !== notice)))
  const quitFailed = Atom.keepAlive(Atom.make(false))
  // A request to add a model belongs to the visit to Models it opened, so opening Models again drops it.
  const addModelRequested = Atom.keepAlive(Atom.make(Option.none<{ readonly visit: number; readonly request: AddModelRequest }>()))
  const addModelRequest = Atom.keepAlive(Atom.make(get => Option.flatMap(get(addModelRequested),
    entry => entry.visit === get(router.visit) ? Option.some(entry.request) : Option.none())))
  const requestAddModel = (request: AddModelRequest) => navigate("models").pipe(
    Effect.zipRight(Effect.sync(() => registry.set(addModelRequested, Option.some({ visit: registry.get(router.visit), request })))))
  const clearAddModelRequest = Effect.sync(() => registry.set(addModelRequested, Option.none()))

  if (Option.isSome(host.shell)) {
    const shell = host.shell.value
    yield* shell.actions.pipe(
      Stream.runForEach(action => {
        switch (action._tag) {
          case "Navigate": return navigate(action.page)
          case "StopModel": return models.stop.pipe(Effect.asVoid, Effect.catchAll(Effect.logError))
          case "ShowNotice": return Effect.sync(() => registry.set(notices, [...registry.get(notices), action.notice]))
          case "QuitFailed": return Effect.sync(() => registry.set(quitFailed, true))
        }
      }),
      Effect.catchAll(Effect.logError),
      Effect.forkScoped,
    )
    yield* Registry.toStream(registry, models.state).pipe(
      Stream.map(result => Result.isSuccess(result) ? modelTrayPresentation(result.value) : { state: { _tag: "Unavailable" as const }, canStop: false }),
      Stream.changesWith((a, b) => a.canStop === b.canStop && trayStateKey(a.state) === trayStateKey(b.state)),
      Stream.runForEach(value => shell.presentModel(value).pipe(Effect.catchAll(Effect.logError))), Effect.forkScoped,
    )
  }
  const resolveQuitFailure = Atom.fn((decision: QuitFailureDecision) => Option.match(host.shell, {
    onNone: () => Effect.fail(unavailable),
    onSome: shell => shell.resolveQuitFailure(decision).pipe(Effect.ensuring(Effect.sync(() => registry.set(quitFailed, false)))),
  }))
  const retryService = Atom.fn((_: void) => Option.match(host.shell, { onNone: () => Effect.fail(unavailable), onSome: shell => shell.retryService }))


  const application = Atom.keepAlive(Atom.make(Option.match(host.shell, { onNone: () => Stream.fail(unavailable), onSome: shell => shell.application })))

  return {
    page: router.page,
    mainPage: router.mainPage,
    visit: router.visit,
    onboardingPending: onboardingPending as Atom.Atom<Option.Option<boolean>>,
    onboardingDownload: onboardingDownload as Atom.Atom<Option.Option<ModelId>>,
    navigate,
    completeOnboarding,
    notices: notices as Atom.Atom<ReadonlyArray<HostNotice>>,
    dismissNotice,
    quitFailed: quitFailed as Atom.Atom<boolean>,
    addModelRequest: addModelRequest as Atom.Atom<Option.Option<AddModelRequest>>,
    requestAddModel,
    clearAddModelRequest,
    resolveQuitFailure,
    retryService,
    readAppearance: host.appearance.read,
    saveAppearance: (preference: AppearancePreference) => host.appearance.save(preference),
    readLanguage: host.language.read,
    saveLanguage: (preference: LanguagePreference) => host.language.save(preference),
    clientWindow: host.window,
    openPathDialog: Option.map(host.shell, shell => shell.chooseOpenPath),
    application,
  }
})
export interface ApplicationSession extends Effect.Effect.Success<typeof makeApplicationSession> {}
export const ApplicationSession = Context.GenericTag<ApplicationSession>("client/ApplicationSession")
export const ApplicationSessionLive = Layer.scoped(ApplicationSession, makeApplicationSession)
