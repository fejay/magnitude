import { ChatPage } from "./components/chat"
import { ErrorBoundary } from "./components/error-boundary"
import { ErrorNotice, NoticeAction } from "./components/error-notice"
import { RestartNotice, reachableAt, restartReason } from "./components/restart-notice"
import { SkeletonLine, ConnectionsSkeleton } from "./components/page-skeletons"
import { MachineCardSkeleton, ModelsSkeleton } from "./components/models/skeletons"
import { Skeleton } from "./components/ui/skeleton"
import { pageLayout } from "./components/page-layout"
import { ServingUsage } from "./components/serving-usage"
import { setAppearancePreference, useAppearancePreference } from "./stores/appearance-store"
import { setLanguagePreference, useLanguagePreference, t } from "./i18n/language-store"
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES, type Language } from "./i18n/translations"
import { Button } from "./components/ui/button"
import { Switch } from "./components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select"
import { MagnitudeMark } from "./components/magnitude-mark"
import {
  ArrowLeftIcon,
  ChatCircleIcon,
  SidebarSimpleIcon,
  ArrowUpRightIcon,
  CubeIcon,
  PlugIcon,
  ChartBarIcon,
  GearSixIcon,
  HardDrivesIcon,
  SlidersIcon,
  WifiHighIcon,
  InfoIcon,
  XIcon,
  MonitorIcon,
  SunIcon,
  MoonIcon,
  FolderOpenIcon,
  BookOpenIcon,
  type Icon,
} from "@phosphor-icons/react"
import { CopyCommand } from "./components/copy-command"
import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Atom, Result, useAtomValue, useAtomSet, useAtomMount } from "@effect-atom/atom-react"
import { Cause, Effect, Equivalence, Option } from "effect"
import { type LocalModelsState, type ProviderModelId } from "@magnitudedev/sdk"
import type { AppearancePreference } from "@magnitudedev/sdk/desktop-host"
import { ServerSettingsFailed, type ModelSource, type ModelStorageSettings, type NetworkAccessChange, type NetworkAccessSettings, type NetworkBind } from "@magnitudedev/sdk"
import { FolderPicker, choosePath, useNativeOpenPath } from "./components/folder-picker"
import { SettingsGroup, SettingsRow } from "./components/settings-row"
import {
  activeLocalModel,
  deriveHardwareRoles,
  useAgentClient,
  type ApplicationPage,
  type MainPage,
  useLocalModels,
  useLocalModelsSelector,
  useLocalInferenceHardware,
  formatStorageSize,
  localModelConnectionOptions,
} from "@magnitudedev/client-common"
import { appearanceReadError } from "./appearance"
import { useNavigate, useServerPlatform, useSession } from "./session"
import { formatStartupRetryDescription, useReconnectAttempt, useRetryNowMillis, useServiceObservation, type ServiceObservation, type ServiceView, type StartupRetry } from "./service-view"
import { signOut, useDisconnectWarning, useRemoteAccess, viewerPlatform } from "./remote-access"
import { useNarrowViewport } from "./lib/viewport"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "./components/ui/alert-dialog"
import { ConfirmDialog } from "./components/confirm-dialog"
import { ActionTooltip } from "./components/ui/tooltip"
import { AppModal, ModalBody } from "./components/app-modal"
import { DocsDialog } from "./components/docs"
import { SettingsStatus } from "./components/settings-status"
import { HarnessConnections, type CommandModel } from "./components/harness-connections"
import { HarnessSetupList } from "./components/harness-setup"
import { OtherApps } from "./components/other-apps"
import { ModelLocationsRow, ModelLocationsView } from "./components/model-locations"
import { HuggingFaceRow } from "./components/hugging-face"
import { HostNotices } from "./components/host-notices"
import { ModelsScreen } from "./components/models/models-screen"
import { MachineCard, MachineStrip } from "./components/models/parts"
import { useMachineGpuPicker } from "./components/models/gpu-picker"
import { machineView } from "./components/models/machine"
import { Explore, exploreFirst, PopularModelsPreloader } from "./components/models/explore"
import { HuggingFaceLogo } from "./components/model-logo"
import { OnboardingScreen } from "./components/models/onboarding-screen"
import { onThisComputer } from "./components/models/data"
import { onboardingCompletedHere, recordOnboardingCompleted } from "./components/models/onboarding-record"
import { useRecommendations } from "./components/models/recommendations"
import { ChatModelSettings } from "./components/chat/model-settings"
import { ChatTabStatus, SidebarChats, type SidebarServiceState } from "./components/chat/sidebar-list"
import { SidebarUpdateProvider, buildVersionChoices, compareSemver, pinnedVersionOf, useApplicationOwner, useApplicationUpdateActions, useApplicationUpdateObservation, useSidebarUpdate, versionSwitchInstruction, type UpdateTransfer } from "./components/application-update"

const ALL_INTERFACES = "all"
const inferenceUrl = (address: string, port: number) => `http://${address}:${port}/inference/v1`
/** The exact command that moves an existing store; the root holds only hub/, locks/ and one JSON file. */
const moveModelsCommand = (platform: string, from: string, to: string) => platform === "win32"
  ? `robocopy "${from}" "${to}" /E /MOVE`
  : `mv "${from}/"* "${to}/"`

/** The computer ModelDock runs on: its photo, name, memory and free disk. */
function ThisMachine() {
  const hardware = useLocalInferenceHardware()
  const gpuPicker = useMachineGpuPicker(Result.isSuccess(hardware) ? hardware.value : null)
  return Result.isSuccess(hardware)
    ? <MachineCard machine={machineView(hardware.value)} {...(gpuPicker ? { gpuPicker } : {})} />
    : <MachineCardSkeleton />
}

/**
 * Unified Models hub: switches cleanly between `Your models (N)` and `Explore` via a top-right toggle.
 * Defaults to `Explore` when 0 models exist on this computer, and `Your models` once at least 1 model is present.
 * Deep links and "Explore other quants" jump straight into `Explore` with the search prefilled.
 */
function ModelsPage({ observation, occluded = false }: { observation: ServiceObservation; occluded?: boolean }) {
  const session = useSession()
  const linked = useAtomValue(session.addModelRequest)
  const onboardingDownloading = Option.isSome(useAtomValue(session.onboardingDownload))
  const clearLinked = useAtomSet(useMemo(() => Atom.fn((_: void) => session.clearAddModelRequest), [session]))
  const hardware = useLocalInferenceHardware()
  const models = useLocalModels()
  const [explicitTab, setExplicitTab] = useState<"yours" | "explore" | null>(null)
  const [initialDefault, setInitialDefault] = useState<"yours" | "explore" | null>(null)
  const [foldersOpen, setFoldersOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const [first, setFirst] = useState<{ readonly query: string; readonly repository: string } | null>(null)
  const memory = Result.isSuccess(hardware) ? deriveHardwareRoles(hardware.value).servingMemory : "Device"
  const recommendations = useRecommendations(false, memory)
  const service = Result.isSuccess(observation.service) ? observation.service.value : null
  const ready = service?._tag === "Ready"
  const linkedQuery = Option.map(linked, request => request._tag === "HuggingFace" ? request.repository : request.query)
  const ownedCount = Result.isSuccess(models) ? modelsOnComputer(models.value) : null

  // Lock the initial landing tab once local inventory resolves, so starting a download from Explore doesn't yank the user away.
  // If Onboarding just started a download, land on Your models so the active download progress is visible right away.
  useEffect(() => {
    if (initialDefault === null && ownedCount !== null) {
      setInitialDefault(ownedCount === 0 && !onboardingDownloading ? "explore" : "yours")
    }
  }, [initialDefault, ownedCount, onboardingDownloading])

  const activeTab: "yours" | "explore" =
    ready && Option.isSome(linkedQuery)
      ? "explore"
      : explicitTab ?? initialDefault ?? "yours"

  const openYours = () => {
    if (Option.isSome(linked)) clearLinked()
    setExplicitTab("yours")
  }
  const openExplore = ({ query, first: firstRepo }: { readonly query: string; readonly first: string | null }) => {
    if (Option.isSome(linked)) clearLinked()
    setTyped(query)
    setFirst(firstRepo === null ? null : { query, repository: firstRepo })
    setExplicitTab("explore")
  }

  return <>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
      <h1 className={pageLayout.pageTitle}>{t().models.title}</h1>
      {ready ? (
        <div role="tablist" aria-label={t().settingsPage.modelsView} className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-750 dark:bg-slate-850">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "yours"}
            onClick={openYours}
            className={activeTab === "yours"
              ? "cursor-pointer rounded-md bg-blue-50 px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:bg-slate-800 dark:text-blue-400"
              : "cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"}
          >
            {ownedCount !== null ? t().modelsPage.yourModelsCount.replace("{count}", String(ownedCount)) : t().modelsPage.yourModelsCount.replace(" ({count})", "")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "explore"}
            onClick={() => setExplicitTab("explore")}
            className={activeTab === "explore"
              ? "inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-blue-50 px-3.5 py-1.5 text-xs font-medium text-blue-700 dark:bg-slate-800 dark:text-blue-400"
              : "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"}
          >
            <HuggingFaceLogo className="size-3.5" />
            {t().modelsPage.explore}
          </button>
        </div>
      ) : (
        <Skeleton aria-hidden="true" className="h-8 w-44" />
      )}
    </div>
    {ready && Result.isSuccess(hardware) ? <MachineStrip machine={machineView(hardware.value)} formFactor={hardware.value.identity.formFactor} /> : <div className="mb-5" />}
    <div>
      {!ready ? (
        Result.isFailure(observation.service)
          ? <ErrorNotice title={t().errors.needsAttention} description={t().errors.serviceUnavailable} />
          : <ModelsSkeleton startingService />
      ) : activeTab === "explore" ? (
        <Explore
          query={Option.getOrElse(linkedQuery, () => typed)}
          memory={memory}
          recommendations={recommendations}
          first={Option.isNone(linkedQuery) && first !== null && first.query === typed ? exploreFirst(first.repository, recommendations.offered) : null}
          owned={new Set(Result.isSuccess(models) ? models.value.models.filter(onThisComputer).map(model => String(model.modelId)) : [])}
          setQuery={next => { if (Option.isSome(linked)) clearLinked(); setTyped(next) }}
          paused={occluded}
        />
      ) : (
        <>
          {!occluded && <PopularModelsPreloader />}
          <ModelsScreen onExplore={openExplore} onOpenFolders={() => setFoldersOpen(true)} />
        </>
      )}
    </div>
    {foldersOpen && (
      <AppModal title={t().models.modelFolders} onClose={() => setFoldersOpen(false)}>
        <ModalBody>
          <ErrorBoundary
            resetKey="model-folders"
            title={t().settingsPage.modelFoldersError}
            description={t().settingsPage.modelFoldersErrorDesc}
            actionLabel="Try again"
          >
            <ModelLocationsView />
          </ErrorBoundary>
        </ModalBody>
      </AppModal>
    )}
  </>
}
function Connections({ serviceReady, selectedModel }: { serviceReady: boolean; selectedModel: Option.Option<ProviderModelId> }) {
  const service = useSession()
  const models = useLocalModels()
  const commandModels = Result.isSuccess(models) ? localModelConnectionOptions(models.value.models) : []
  const canConnect = serviceReady && commandModels.length > 0
  const navigate = useNavigate()
  const state = useAtomValue(service.application)
  // The desktop app, its service, and the agents always share one computer and user, so it
  // configures agents in place. A browser can't know where its viewer's agents run.
  const desktop = Option.isSome(service.clientWindow)
  // A desktop window serves its own loopback endpoint; a browser reaches the service at its own origin.
  const apiOrigin = desktop
    ? (Result.isSuccess(state) ? Option.some(`http://127.0.0.1:${new URL(state.value.endpoint).port}`) : Option.none<string>())
    : Option.some(window.location.origin)
  const platform = useServerPlatform()
  const { remote } = useRemoteAccess()
  const client = useAgentClient()
  const network = useAtomValue(client.Configuration.GetNetworkAccess({})).result
  const active = Result.isSuccess(models) ? Option.getOrUndefined(activeLocalModel(models.value))?.model.modelId : undefined
  const defaultModel = commandModels.find(model => model.id === active)?.id ?? commandModels[0]?.id
  // One rhythm for the page's blocks, whichever are shown: each is separated from the next by the same gap.
  return <div className="flex flex-col gap-6">
    {!serviceReady && <p className="text-sm text-slate-500">{desktop ? t().connections.configChecksDesktop : t().connections.configChecksBrowser}</p>}
    {serviceReady && !canConnect && !Result.isInitial(models) && <ErrorNotice severity={Result.isFailure(models) ? "error" : "info"} title={Result.isFailure(models) ? t().connections.couldntCheckModels : t().connections.downloadAModel} description={Result.isFailure(models) ? t().connections.checkService : t().connections.downloadAModelDesc} actions={!Result.isFailure(models) && <Button variant="outline" size="sm" className="mt-1" onClick={() => navigate("models")}>{t().connections.openModels}</Button>} />}
    {desktop
      ? <DesktopHarnessConnections canConnect={canConnect} models={commandModels} defaultModel={defaultModel} platform={platform} selectedModel={selectedModel} />
      : Option.isSome(apiOrigin) && <HarnessSetupList defaultModel={defaultModel} origin={apiOrigin.value} remote={remote} platform={viewerPlatform()} />}
    {Option.isSome(apiOrigin) && <OtherApps origin={apiOrigin.value} model={defaultModel} platform={remote ? viewerPlatform() : platform} remote={remote} networkAccess={Result.isSuccess(network) && network.value.enabled} onOpenSettings={() => navigate("settings")} />}
  </div>
}
/** One-click connections, for the desktop app only: it runs where the agents run. */
function DesktopHarnessConnections({ canConnect, models, defaultModel, platform, selectedModel }: { canConnect: boolean; models: readonly CommandModel[]; defaultModel: ProviderModelId | undefined; platform: string; selectedModel: Option.Option<ProviderModelId> }) {
  const client = useAgentClient()
  const rows = useAtomValue(client.Connections.WatchHarnessConnections({})).result
  const connect = useAtomSet(client.Connections.ConnectHarness)
  const disconnect = useAtomSet(client.Connections.DisconnectHarness)
  const connecting = useAtomValue(client.Connections.ConnectHarness)
  const disconnecting = useAtomValue(client.Connections.DisconnectHarness)
  const busy = connecting.waiting || disconnecting.waiting
  const error = !busy && firstFailure([connecting, disconnecting])
  return <>
    {error && Result.isFailure(error) && <ErrorNotice title={Result.isFailure(disconnecting) ? t().connections.couldntDisconnect : t().connections.couldntConnect} description={t().connections.connectErrorDesc} />}
    {Result.isFailure(rows) ? <ErrorNotice title={t().connections.couldntCheckConnections} description={t().connections.statusUnavailable} />
      : !Result.isSuccess(rows) ? <ConnectionsSkeleton />
      : rows.value._tag === "Unavailable" ? <ErrorNotice title={t().connections.couldntCheckConnections} description={t().connections.configInaccessible} />
      : <HarnessConnections connections={rows.value.connections} busy={busy} canConnect={canConnect} models={models} defaultModel={defaultModel} platform={platform}
          onConnect={harness => connect({ harness, model: selectedModel, installSkill: true })} onDisconnect={harness => disconnect({ harness })} />}
  </>
}
const firstFailure = (results: ReadonlyArray<Result.Result<unknown, unknown>>) => results.find((result): result is Result.Failure<unknown, unknown> => Result.isFailure(result) && !result.waiting)
function ThemeRow() {
  const appearance = useAppearancePreference()
  const session = useSession()
  const saveAppearance = useMemo(() => Atom.fn((preference: AppearancePreference) => session.saveAppearance(preference).pipe(
    Effect.tap(() => Effect.sync(() => setAppearancePreference(preference))))), [session])
  const save = useAtomSet(saveAppearance)
  const saving = useAtomValue(saveAppearance)
  const readError = useAtomValue(appearanceReadError)
  return <SettingsRow label={t().settings.theme} alert={!saving.waiting && (Result.isFailure(saving) ? <ErrorNotice title={t().settingsPage.themeSaveFailed} description={t().settingsPage.themeSaveFailedDesc} /> : readError ? <ErrorNotice title={t().settingsPage.themeReadFailed} description={t().settingsPage.themeReadFailedDesc} /> : undefined)} control={
    <div className="inline-flex rounded-md border border-slate-300 p-0.5 dark:border-slate-700" role="group" aria-label={t().settingsPage.themeAria}>
      {(["system", "light", "dark"] as const).map(value => { const Icon = value === "system" ? MonitorIcon : value === "light" ? SunIcon : MoonIcon
        return <Button key={value} size="sm" variant={appearance === value ? "secondary" : "ghost"} aria-pressed={appearance === value} disabled={saving.waiting} onClick={() => save(value)}><Icon />{value === "system" ? t().common.system : value === "light" ? t().common.light : t().common.dark}</Button> })}
    </div>} />
}
function LanguageRow() {
  const language = useLanguagePreference()
  const session = useSession()
  const saveLanguage = useMemo(() => Atom.fn((preference: Language) => session.saveLanguage(preference).pipe(
    Effect.tap(() => Effect.sync(() => setLanguagePreference(preference))))), [session])
  const save = useAtomSet(saveLanguage)
  const saving = useAtomValue(saveLanguage)
  return <SettingsRow label={t().settings.language} alert={!saving.waiting && Result.isFailure(saving) ? <ErrorNotice title={t().settingsPage.languageSaveFailed} description={t().settingsPage.languageSaveFailedDesc} /> : undefined} control={
    <div className="inline-flex rounded-md border border-slate-300 p-0.5 dark:border-slate-700" role="group" aria-label={t().settings.language}>
      {SUPPORTED_LANGUAGES.map(value =>
        <Button key={value} size="sm" variant={language === value ? "secondary" : "ghost"} aria-pressed={language === value} disabled={saving.waiting} onClick={() => save(value)}>{LANGUAGE_LABELS[value]}</Button>)}
    </div>} />
}
function LaunchAtLoginRow() {
  const client = useAgentClient()
  const { owner, supports } = useApplicationOwner()
  const state = Result.flatMap(owner, value => Option.match(value.loginStartup, { onNone: () => Result.initial(), onSome: login => Result.success(login) }))
  const setLaunchAtLogin = useAtomSet(client.Application.SetLaunchAtLogin)
  const set = (enabled: boolean) => setLaunchAtLogin({ enabled })
  const change = useAtomValue(client.Application.SetLaunchAtLogin)
  if (Result.isSuccess(owner) && !supports("LaunchAtLogin")) return null
  const current = Result.isSuccess(state) ? state.value : null
  const enabled = current?._tag === "Enabled" || current?._tag === "RequiresApproval"
  const hint = current?._tag === "Unavailable" ? current.message
    : current?._tag === "RequiresApproval" ? t().settingsPage.launchApprovalHint
    : t().settingsPage.launchBackgroundHint
  const alert = !change.waiting && Result.isFailure(change) ? <ErrorNotice title={t().settingsPage.launchUpdateFailed} description={t().settingsPage.launchUpdateFailedDesc} /> : Result.isFailure(state) ? <ErrorNotice title={t().settingsPage.launchCheckFailed} description={t().settingsPage.launchCheckFailedDesc} /> : undefined
  return <SettingsRow label={t().settings.launchAtLogin} hint={Result.isInitial(state) ? <SkeletonLine className="h-4 text-xs" width="160px" /> : hint} alert={alert}
    control={current && <Switch aria-label={t().settings.launchAtLogin} checked={enabled} disabled={current._tag === "Unavailable" || change.waiting} onCheckedChange={checked => set(checked)} />} />
}
function ModelStorageRow() {
  const client = useAgentClient()
  const platform = useServerPlatform()
  const settings = useAtomValue(client.Configuration.GetModelStorage({})).result
  const save = useAtomSet(client.Configuration.SetModelStorage)
  const saving = useAtomValue(client.Configuration.SetModelStorage)
  const [choosing, setChoosing] = useState(false)
  const [previousPath, setPreviousPath] = useState<string | null>(null)
  const busy = saving.waiting
  const current = Result.isSuccess(settings) ? settings.value : null
  const native = useNativeOpenPath()
  const applyPath = (next: Option.Option<string>) => {
    if (current) setPreviousPath(current.active)
    save({ path: next })
  }
  const chooseFolder = choosePath(native, { title: t().modelsPage.chooseFolderTitle, defaultPath: current ? Option.some(current.path) : Option.none() }, path => applyPath(Option.some(path)), () => setChoosing(true))
  const failure = firstFailure([saving])
  const refusal = failure ? Option.flatMap(Cause.failureOption(failure.cause), error => error instanceof ServerSettingsFailed ? Option.some(error.message) : Option.none()) : Option.none<string>()
  const switchedLive = current !== null && current.path === current.active && previousPath !== null && previousPath !== current.active
  return <>
    <FolderPicker open={choosing} onOpenChange={setChoosing} initialPath={current ? Option.some(current.path) : Option.none()}
      title={t().modelsPage.chooseFolderTitle} description={t().modelsPage.chooseFolderDesc} confirmLabel={t().modelsPage.useThisFolder}
      onChoose={path => applyPath(Option.some(path))} />
    <SettingsRow label={t().settings.modelStorage} alert={!busy && failure ? <ErrorNotice title={t().settingsPage.storageSaveFailed} description={Option.getOrElse(refusal, () => t().settingsPage.storageSaveFailedDesc)} /> : Result.isFailure(settings) ? <ErrorNotice title={t().settingsPage.storageReadFailed} description={t().settingsPage.storageReadFailedDesc} /> : current && Option.isSome(current.warning) ? <ErrorNotice severity="warning" title={t().settingsPage.storageWarning} description={t().settingsPage.storageWarningDesc} /> : undefined}
      hint={current ? <span className="block truncate" title={current.path}>{t().settingsPage.currentPath.replace("{path}", "")}<span className="text-slate-700 dark:text-slate-300" data-testid="model-storage-path">{current.path}</span>{current.source === "Default" && t().settingsPage.defaultSuffix}</span>  : Result.isInitial(settings) ? <SkeletonLine className="h-4 text-xs" width="220px" /> : undefined}
      control={<>
        {(current?.source === "Configured" || (current && Option.isSome(current.warning))) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => applyPath(Option.none())}>{t().settingsPage.useDefault}</Button>}
        <Button size="sm" variant="outline" disabled={!current || busy} onClick={chooseFolder}><FolderOpenIcon />{busy ? t().settingsPage.switching : t().models.change}</Button>
      </>}>
      {switchedLive && <details className="mt-2 text-xs text-slate-600 dark:text-slate-400">
        <summary className="w-fit cursor-pointer rounded py-0.5 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500">{t().settingsPage.switchedLive}</summary>
        <p className="my-2">{t().settingsPage.switchedLiveNote}</p>
        <CopyCommand command={moveModelsCommand(platform, previousPath, current.active)} label={t().settingsPage.copyMoveCommand} />
      </details>}
    </SettingsRow>
  </>
}
/** Where searches and downloads read models from. The engine reads it once, at service start. */
function ModelSourceRow() {
  const client = useAgentClient()
  const settings = useAtomValue(client.Configuration.GetModelSource({})).result
  const save = useAtomSet(client.Configuration.SetModelSource)
  const saving = useAtomValue(client.Configuration.SetModelSource)
  const busy = saving.waiting
  const current = Result.isSuccess(settings) ? settings.value : null
  const failure = firstFailure([saving])
  const refusal = failure ? Option.flatMap(Cause.failureOption(failure.cause), error => error instanceof ServerSettingsFailed ? Option.some(error.message) : Option.none()) : Option.none<string>()
  const sources: Array<{ value: ModelSource; label: string }> = [
    { value: "huggingFace", label: t().settingsPage.modelSourceHuggingFace },
    { value: "hfMirror", label: t().settingsPage.modelSourceHfMirror },
  ]
  return <SettingsRow label={t().settings.modelSource}
    alert={!busy && failure ? <ErrorNotice title={t().settingsPage.modelSourceSaveFailed} description={Option.getOrElse(refusal, () => t().settingsPage.modelSourceSaveFailedDesc)} /> : Result.isFailure(settings) ? <ErrorNotice title={t().settingsPage.modelSourceReadFailed} description={t().settingsPage.modelSourceReadFailedDesc} /> : undefined}
    hint={current ? t().settingsPage.modelSourceHint : Result.isInitial(settings) ? <SkeletonLine className="h-4 text-xs" width="180px" /> : undefined}
    control={current && <Select items={sources} value={current.source} disabled={busy}
      onValueChange={value => { if (value !== null && value !== current.source) save({ source: value as ModelSource }) }}>
      <SelectTrigger aria-label={t().settings.modelSource} className="min-w-48"><SelectValue /></SelectTrigger>
      <SelectContent>{sources.map(source => <SelectItem key={source.value} value={source.value}>{source.label}</SelectItem>)}</SelectContent>
    </Select>}>
  </SettingsRow>
}
function useRestartPending() {
  const client = useAgentClient()
  const storage = useAtomValue(client.Configuration.GetModelStorage({})).result
  const network = useAtomValue(client.Configuration.GetNetworkAccess({})).result
  const source = useAtomValue(client.Configuration.GetModelSource({})).result
  const storageValue = Result.isSuccess(storage) ? storage.value : null
  const sourceValue = Result.isSuccess(source) ? source.value : null
  return { storageValue, storagePending: storageValue !== null && storageValue.path !== storageValue.active, network: Result.isSuccess(network) && network.value.pending ? Option.some(network.value) : Option.none(), sourcePending: sourceValue !== null && sourceValue.source !== sourceValue.active }
}
/** Restarts ModelDock where its owner can, telling remote viewers first that they will be disconnected. */
function RestartRequired({ storage, network, source }: { storage: Option.Option<ModelStorageSettings>; network: Option.Option<NetworkAccessSettings>; source: boolean }) {
  const client = useAgentClient()
  const platform = useServerPlatform()
  const { supports } = useApplicationOwner()
  const restartApplication = useAtomSet(client.Application.RestartApplication)
  const disconnect = useDisconnectWarning()
  const relaunching = useAtomValue(client.Application.RestartApplication)
  return <>
    {disconnect.dialog}
    <RestartNotice reason={restartReason({ storage: Option.isSome(storage), network, source })} canRestart={supports("RestartService")}
      failed={Result.isFailure(relaunching) && !relaunching.waiting} restarting={relaunching.waiting}
      onRestart={() => disconnect.warn("Restart", () => restartApplication({}))}>
      {Option.isSome(storage) && <details className="mt-2 text-xs text-slate-600 dark:text-slate-400">
        <summary className="w-fit cursor-pointer rounded py-0.5 hover:underline focus-visible:outline-2 focus-visible:outline-blue-500">{t().settingsPage.movingExisting}</summary>
        <p className="my-2">{t().settingsPage.moveNote}</p>
        <CopyCommand command={moveModelsCommand(platform, storage.value.active, storage.value.path)} label={t().settingsPage.copyMoveCommand} />
      </details>}
    </RestartNotice>
  </>
}
/** Below the page (or the scrolling content of Settings), in its own space, so the content scrolls above it rather than under it. */
function RestartRequiredBar({ className = "px-4 py-3 md:px-10" }: { className?: string }) {
  const { storageValue, storagePending, network, sourcePending } = useRestartPending()
  if (!storagePending && Option.isNone(network) && !sourcePending) return null
  return <div className={`shrink-0 border-t border-slate-200 dark:border-slate-750 ${className}`}>
    <div className="mx-auto max-w-[min(100%,72rem)]"><RestartRequired source={sourcePending} storage={storagePending ? Option.fromNullable(storageValue) : Option.none()} network={network} /></div>
  </div>
}

function NetworkAccessRows() {
  const client = useAgentClient()
  const settings = useAtomValue(client.Configuration.GetNetworkAccess({})).result
  const save = useAtomSet(client.Configuration.SetNetworkAccess)
  const update = (change: Partial<NetworkAccessChange>) => save({ enabled: Option.none(), bind: Option.none(), requireApiKey: Option.none(), ...change })
  const disconnect = useDisconnectWarning()
  const updating = useAtomValue(client.Configuration.SetNetworkAccess)
  const regenerate = useAtomSet(client.Configuration.RegenerateNetworkApiKey)
  const regenerating = useAtomValue(client.Configuration.RegenerateNetworkApiKey)
  const current = Result.isSuccess(settings) ? settings.value : null
  // A container always serves on every interface with a key, set by its environment; Settings only shows it.
  const managed = current?.container === true
  const busy = updating.waiting || regenerating.waiting || managed
  const failure = firstFailure([updating, regenerating])
  const reachable = current ? Option.getOrUndefined(reachableAt(current)) : undefined
  return <>
    {disconnect.dialog}
    <SettingsRow label={t().settings.networkAccess} hint={current ? <>{managed ? t().settingsPage.managedNetworkHint : t().settingsPage.localNetworkHint}<a href={managed ? "https://docs.magnitude.dev/installation/docker" : "https://docs.magnitude.dev/api/network-access"} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-slate-700 hover:underline dark:text-slate-300">{managed ? t().settingsPage.dockerGuide : t().settingsPage.networkGuide}<ArrowUpRightIcon aria-hidden="true" className="size-3" /></a></> : Result.isInitial(settings) ? <SkeletonLine className="h-4 text-xs" width="240px" /> : undefined}
      alert={!busy && failure ? <ErrorNotice title={t().settingsPage.networkSaveFailed} description={t().settingsPage.networkSaveFailedDesc} /> : Result.isFailure(settings) ? <ErrorNotice title={t().settingsPage.networkReadFailed} description={t().settingsPage.networkReadFailedDesc} /> : current && Option.isSome(current.warning) ? <ErrorNotice severity="warning" title={t().settingsPage.networkInvalid} description={t().settingsPage.networkInvalidDesc} /> : undefined}
      control={current && <Switch aria-label={t().settings.networkAccess} checked={current.enabled} disabled={busy} onCheckedChange={checked => checked ? update({ enabled: Option.some(true) }) : disconnect.warn("TurnOffNetworkAccess", () => update({ enabled: Option.some(false) }))} />} />
    {current?.enabled && <>
      {!managed && <SettingsRow nested label={t().settingsPage.address} hint={current.interfaces.length === 0 ? t().settingsPage.noInterfaces : t().settingsPage.addressHint}
        control={<Select items={[{ value: ALL_INTERFACES, label: t().settingsPage.allInterfaces }, ...current.interfaces.map(entry => ({ value: entry.address, label: `${entry.address} (${entry.kind === "tailscale" ? "Tailscale" : entry.name})` }))]}
          value={Option.getOrElse(current.bind, () => ALL_INTERFACES)} onValueChange={value => value === ALL_INTERFACES || value === null ? update({ bind: Option.some<NetworkBind>({ _tag: "AllInterfaces" }) }) : disconnect.warn("ChangeAddress", () => update({ bind: Option.some<NetworkBind>({ _tag: "Address", address: String(value) }) }))}>
          <SelectTrigger aria-label={t().settingsPage.networkAddress} className="min-w-56"><SelectValue /></SelectTrigger>
          <SelectContent>{[<SelectItem key={ALL_INTERFACES} value={ALL_INTERFACES}>{t().settingsPage.allInterfaces}</SelectItem>, ...current.interfaces.map(entry => <SelectItem key={entry.address} value={entry.address}>{entry.address} ({entry.kind === "tailscale" ? "Tailscale" : entry.name})</SelectItem>)]}</SelectContent>
        </Select>} />}
      <SettingsRow nested label={t().settingsPage.apiKey} hint={current.requireApiKey ? t().settingsPage.apiKeyRequiredHint : t().settingsPage.apiKeyOptionalHint}
        control={<>{!managed && <Button size="sm" variant="ghost" disabled={busy} onClick={() => disconnect.warn("RegenerateKey", () => regenerate({}))}>{t().settingsPage.regenerate}</Button>}<span className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400"><span aria-hidden="true">{t().settingsPage.require}</span><Switch aria-label={t().settingsPage.requireApiKey} checked={current.requireApiKey} disabled={busy} onCheckedChange={checked => checked ? update({ requireApiKey: Option.some(true) }) : disconnect.warn("StopRequiringKey", () => update({ requireApiKey: Option.some(false) }))} /></span></>}>
        {Option.isSome(current.apiKey) && current.requireApiKey && <div className="mt-2"><CopyCommand command={current.apiKey.value} label={t().settingsPage.copyApiKey} /></div>}
      </SettingsRow>
      {reachable && !managed && <SettingsRow nested label={t().settingsPage.reachableAt} hint={t().settingsPage.reachableHint.replace("{keyNote}", current.requireApiKey ? t().settingsPage.keyNote : "")}>
        <div className="mt-2"><CopyCommand command={inferenceUrl(reachable, current.port)} label={t().settingsPage.copyBaseUrl} /></div>
      </SettingsRow>}
    </>}
  </>
}
const failedUpdatePhrase = (kind: "verify" | "install" | "authorization" | "startup"): string => {
  const copy = t().settingsPage
  switch (kind) {
    case "verify": return copy.failedVerify
    case "install": return copy.failedInstall
    case "authorization": return copy.failedAuthorization
    case "startup": return copy.failedStartup
  }
}

function AboutRow() {
  const client = useAgentClient()
  const health = useAtomValue(client.Connection.Health({})).result
  const runningVersion = Result.isSuccess(health) ? String(health.value.version) : undefined
  const { observation, snapshot } = useApplicationUpdateObservation()
  const { check, discard, download, restart, checking, downloading, restarting, discarding, pending, dialog } = useApplicationUpdateActions()
  const pinned = pinnedVersionOf(snapshot)
  const version = runningVersion
    ? Option.match(pinned, {
      onNone: () => `ModelDock ${runningVersion}`,
      onSome: value => value === runningVersion ? `ModelDock ${runningVersion}${t().settingsPage.pinnedSuffix}` : `ModelDock ${runningVersion}${t().settingsPage.pinnedTo.replace("{version}", value)}`,
    })
    : Result.isFailure(health) ? "ModelDock" : <SkeletonLine className="h-5 text-sm" width="120px" />
  const current: UpdateTransfer | undefined = snapshot?.transfer
  const message = !current ? Result.isFailure(observation) ? t().settingsPage.updateStatusUnavailable : t().settingsPage.readingUpdateStatus
    : current._tag === "Idle" ? Option.match(pinned, {
      onNone: () => snapshot?.check._tag === "Succeeded" ? t().settingsPage.upToDate : t().settingsPage.checksAutomatically,
      onSome: () => t().settingsPage.updatesPaused,
    })
    : current._tag === "Available" ? Option.match(pinned, {
      onNone: () => `${t().settingsPage.versionAvailable.replace("{version}", current.version).replace("{size}", formatStorageSize(current.bytes))}${Option.match(current.failed, {
        onNone: () => "", onSome: failed => t().settingsPage.failedNote.replace("{reason}", failedUpdatePhrase(failed)) })}`,
      onSome: value => t().settingsPage.pinnedVersionAvailable.replace("{version}", value).replace("{available}", current.version),
    })
    : current._tag === "Downloading" ? t().settingsPage.downloadingVersion.replace("{version}", current.version).replace("{done}", formatStorageSize(current.completed)).replace("{total}", formatStorageSize(current.total))
    : current._tag === "Cancelling" ? t().settingsPage.stoppingDownload
    : current._tag === "Staging" ? t().settingsPage.preparingVersion.replace("{version}", current.version)
    : current._tag === "Ready" ? t().settingsPage.readyNote.replace("{version}", current.version)
    : current._tag === "ImageAvailable" ? t().settingsPage.imageAvailable.replace("{version}", current.version)
    : current._tag === "Closed" ? t().settingsPage.quitting : current._tag === "Unavailable" ? t().settingsPage.updatesUnavailable : undefined
  const actionFailure = firstFailure([checking, downloading, restarting, discarding])
  const checkFailed = snapshot?.check._tag === "Failed"
  const installable = current?._tag === "Ready" || current?._tag === "InstallationFailed"
  const hasFailure = Boolean(actionFailure || checkFailed || current?._tag === "Failed" || current?._tag === "InstallationFailed")
  const busy = pending || checking.waiting || snapshot?.check._tag === "Checking"
  const actions = <>
    {installable ? <><NoticeAction disabled={busy} onClick={() => restart()}>{t().settingsPage.retryUpdate}</NoticeAction><NoticeAction disabled={busy} onClick={() => discard()}>{t().settingsPage.discardDownload}</NoticeAction></>
      : current?._tag === "Available" && Option.isNone(pinned) ? <NoticeAction disabled={busy} onClick={() => download()}>{t().settingsPage.downloadUpdate}</NoticeAction>
      : current && !["Unavailable", "Closed"].includes(current._tag) ? <NoticeAction disabled={busy} onClick={() => check()}>{t().settingsPage.checkForUpdates}</NoticeAction> : null}
  </>
  const restartLabel = installable && current.explicit ? t().settingsPage.restartToInstall.replace("{version}", current.version) : t().settingsPage.restartToUpdate
  return <>{dialog}<SettingsRow label={version} hint={Result.isInitial(observation) ? <SkeletonLine className="h-4 text-xs" width="160px" /> : message}
    children={current?._tag === "ImageAvailable" && <div className="mt-2"><CopyCommand command={`docker pull ${current.image}`} label={t().settingsPage.copyPullCommand} /></div>}
    alert={hasFailure && !busy ? <ErrorNotice
      title={Result.isFailure(discarding) && !discarding.waiting ? t().settingsPage.couldntDiscardUpdate : current?._tag === "InstallationFailed" ? t().settingsPage.updateNotCompleted : checkFailed ? t().settingsPage.couldntCheckUpdates : t().settingsPage.updateCouldntFinish}
      description={installable ? t().settingsPage.preparedStillAvailable
        : snapshot?.check._tag === "Failed" ? snapshot.check.message
        : current?._tag === "Failed" ? current.message : t().settingsPage.checkConnection}
      actions={actions} /> : undefined}
    control={hasFailure ? busy ? <span className="text-xs text-slate-500">{t().settingsPage.working}</span> : null : <>
      {installable && <Button size="sm" variant="ghost" disabled={pending} onClick={() => discard()}>{t().settingsPage.discardDownload}</Button>}
      {installable ? <Button size="sm" disabled={pending} onClick={() => restart()}>{restartLabel}</Button>
        : current?._tag === "Available" && Option.isNone(pinned) ? <Button size="sm" disabled={pending} onClick={() => download()}>{t().settingsPage.downloadUpdate}</Button>
        : current && !["Unavailable", "Closed"].includes(current._tag) ? <Button size="sm" variant="outline" disabled={busy} onClick={() => check()}>{busy ? t().modelsPage.checking : t().settingsPage.checkForUpdates}</Button>
        : null}
    </>} /></>
}

function VersionRow() {
  const client = useAgentClient()
  const health = useAtomValue(client.Connection.Health({})).result
  const runningVersion = Result.isSuccess(health) ? String(health.value.version) : undefined
  const { supports, snapshot } = useApplicationUpdateObservation()
  const { setPin, installVersion, refresh, settingPin, installingVersion, pending } = useApplicationUpdateActions()
  const [selectedTarget, setSelectedTarget] = useState<string | null>(null)
  useEffect(() => { refresh() }, [client])
  if (!snapshot) return null
  const isDocker = Option.contains(snapshot.downgradeMode ?? Option.none(), "Docker")
  if (!supports("Updates") && !isDocker) return null
  if (snapshot.transfer._tag === "Unavailable" && !isDocker) return null
  const pinned = pinnedVersionOf(snapshot)
  const previous = snapshot.previousVersion ?? Option.none<string>()
  const versionsState = Option.getOrElse(snapshot.availableVersions ?? Option.none(), () => ({ _tag: "Idle" as const }))
  const remoteVersions = versionsState._tag === "Loaded" ? versionsState.versions : []
  const choices = buildVersionChoices({ remoteVersions, currentVersion: runningVersion, previousVersion: previous, pinnedVersion: pinned })
  const activeTransfer = snapshot.transfer._tag === "Downloading" || snapshot.transfer._tag === "Staging" || snapshot.transfer._tag === "Cancelling"
  const closed = snapshot.transfer._tag === "Closed"
  const disabled = pending || activeTransfer || closed
  const pinnedDiffers = selectedTarget === null && Option.isSome(pinned) && runningVersion !== undefined && pinned.value !== runningVersion
  const selectedInstruction = selectedTarget ? versionSwitchInstruction(snapshot.downgradeMode, runningVersion, selectedTarget) : Option.none()
  const pinnedInstruction = pinnedDiffers && Option.isSome(pinned)
    ? versionSwitchInstruction(snapshot.downgradeMode, runningVersion, pinned.value)
    : Option.none()
  const commandInstruction = Option.isSome(selectedInstruction) ? selectedInstruction : pinnedInstruction
  const confirmTarget = selectedTarget !== null && Option.isNone(selectedInstruction) ? selectedTarget : null
  const isRevert = confirmTarget !== null && runningVersion !== undefined && compareSemver(confirmTarget, runningVersion) < 0
  const currentValue = (selectedTarget !== null && Option.isSome(selectedInstruction) ? selectedTarget : null) ?? Option.getOrElse(pinned, () => "latest")
  const canQuickRevert = Option.isSome(previous) && runningVersion !== undefined && compareSemver(previous.value, runningVersion) < 0
    && !activeTransfer && !closed && selectedTarget !== previous.value
  const error = firstFailure([settingPin, installingVersion])
  const errorMessage = error
    ? Option.match(Cause.failureOption(error.cause), {
      onNone: () => t().settingsPage.checkConnection,
      onSome: failure => typeof failure === "object" && failure !== null && "message" in failure && typeof failure.message === "string"
        ? failure.message
        : t().settingsPage.checkConnection,
    })
    : undefined
  const onSelect = (next: string | null) => {
    if (!next) return
    if (next === "latest") {
      setSelectedTarget(null)
      if (!isDocker && Option.isSome(pinned)) setPin(Option.none())
      return
    }
    if (next === runningVersion) {
      setSelectedTarget(null)
      if (!isDocker) setPin(Option.some(next))
      return
    }
    setSelectedTarget(next)
  }
  const hint = versionsState._tag === "Loading" ? t().settingsPage.loadingReleases
    : versionsState._tag === "Failed" ? t().settingsPage.offlineSaved
    : isDocker ? t().settingsPage.chooseTag
    : t().settingsPage.savedConfig
  return <>
    <ConfirmDialog
      open={confirmTarget !== null}
      onOpenChange={open => { if (!open) setSelectedTarget(null) }}
      title={confirmTarget ? (isRevert ? t().settingsPage.revertQuestion.replace("{version}", confirmTarget) : t().settingsPage.switchQuestion.replace("{version}", confirmTarget)) : ""}
      description={confirmTarget ? t().settingsPage.switchDescription.replace("{version}", confirmTarget) : undefined}
      confirmLabel={confirmTarget ? t().settingsPage.installVersion.replace("{version}", confirmTarget) : t().settingsPage.install}
      onConfirm={() => {
        if (!confirmTarget) return
        const target = confirmTarget
        setSelectedTarget(null)
        installVersion(target)
      }}
    />
    <SettingsRow label={t().settingsPage.release} hint={hint}
      alert={errorMessage && !pending ? <ErrorNotice title={t().settingsPage.couldntChangeVersion} description={errorMessage} /> : undefined}
      control={<div className="flex items-center gap-2">
        {canQuickRevert && Option.isSome(previous) && (
          <Button size="sm" variant="outline" disabled={disabled} onClick={() => setSelectedTarget(previous.value)}>
            {t().settingsPage.revertTo.replace("{version}", previous.value)}
          </Button>
        )}
        <Select items={choices} value={currentValue} onValueChange={onSelect} disabled={disabled}>
          <SelectTrigger aria-label={t().settingsPage.releaseAria} className="w-44 text-[13px]"><SelectValue /></SelectTrigger>
          <SelectContent>{choices.map(choice => <SelectItem key={choice.value} value={choice.value}>{choice.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>}>
      {Option.isSome(commandInstruction) && (
        <div className="mt-2 space-y-1.5">
          <p className="text-xs text-slate-500 dark:text-slate-400">{commandInstruction.value.hint}</p>
          <CopyCommand command={commandInstruction.value.command} label={commandInstruction.value.label} />
        </div>
      )}
    </SettingsRow>
  </>
}
function SignOutRow() {
  const { origin } = useRemoteAccess()
  const action = useMemo(() => Atom.fn((_: void) => signOut(origin)), [origin])
  const run = useAtomSet(action)
  const signingOut = useAtomValue(action)
  return <SettingsRow label={t().settingsPage.signedInElsewhere} hint={t().settingsPage.signedInElsewhereHint.replace("{host}", new URL(origin).host)}
    alert={Result.isFailure(signingOut) && !signingOut.waiting ? <ErrorNotice title={t().settingsPage.couldntSignOut} description={t().settingsPage.couldntSignOutDesc} /> : undefined}
    control={<Button size="sm" variant="outline" disabled={signingOut.waiting} onClick={() => run()}>{t().settingsPage.signOut}</Button>} />
}
type SettingsTab = "general" | "chat" | "storage" | "network" | "usage" | "about"
const settingsTabs: ReadonlyArray<{ readonly key: SettingsTab; readonly label: string; readonly icon: Icon }> = [
  { key: "general", label: "General", icon: SlidersIcon },
  { key: "chat", label: "Chat", icon: ChatCircleIcon },
  { key: "storage", label: "Storage", icon: HardDrivesIcon },
  { key: "network", label: "Network", icon: WifiHighIcon },
  { key: "usage", label: "Usage", icon: ChartBarIcon },
  { key: "about", label: "About", icon: InfoIcon },
]
const settingsTabFor = (page: ApplicationPage): SettingsTab => page === "usage" ? page : "general"

/**
 * Settings in its modal: its sections listed on the left, or in a menu above them in a narrow window, and the chosen
 * one beside them. Model locations replaces the section, with a back arrow over it.
 */
function SettingsModal({ observation, initial, onClose }: { observation: ServiceObservation; initial: SettingsTab; onClose: () => void }) {
  // A fresh mount observes hand edits; writes refresh in their own Effect actions.
  const client = useAgentClient()
  const navigate = useNavigate()
  const { remote } = useRemoteAccess()
  const narrow = useNarrowViewport()
  const [tab, setTab] = useState(initial)
  const [locations, setLocations] = useState(false)
  const refreshUpdateState = useAtomSet(client.Application.RefreshApplicationUpdateState)
  useEffect(() => { refreshUpdateState({}) }, [client])
  useAtomMount(useMemo(() => Atom.make(Effect.all([Atom.refresh(client.Configuration.GetModelStorage({})), Atom.refresh(client.Configuration.GetModelSource({})), Atom.refresh(client.Configuration.GetNetworkAccess({})), Atom.refresh(client.Models.ListModelLocations({}))], { discard: true })), [client]))
  const choose = (next: SettingsTab) => { setLocations(false); setTab(next) }
  const tt = t()
  const tabs = settingsTabs.map(tab => ({ ...tab, label: tab.key === "general" ? tt.settings.general : tab.key === "chat" ? tt.settings.chatTab : tab.key === "storage" ? tt.settings.storage : tab.key === "network" ? tt.settings.network : tab.key === "usage" ? tt.settings.usage : tt.settingsPage.about }))
  return <AppModal title={tt.settings.title} onClose={onClose}>
    <div className={narrow ? "flex min-h-0 flex-1 flex-col" : "flex min-h-0 flex-1"}>
      {narrow
        ? <div className="shrink-0 border-b border-slate-200 px-6 py-3 dark:border-slate-750">
            <Select items={tabs.map(({ key, label }) => ({ value: key, label }))} value={tab} onValueChange={next => { if (next) choose(next as SettingsTab) }}>
              <SelectTrigger aria-label={tt.settingsPage.settingsSection} className="w-full text-[13px]"><SelectValue /></SelectTrigger>
              <SelectContent>{tabs.map(({ key, label }) => <SelectItem key={key} value={key}>{label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        : <nav aria-label={tt.settingsPage.settingsSections} className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-slate-200 p-3 dark:border-slate-750">
            {tabs.map(({ key, label, icon: TabIcon }) =>
              <button key={key} type="button" aria-current={tab === key ? "page" : undefined} onClick={() => choose(key)}
                className={`relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium transition-colors duration-150 ${tab === key ? "bg-blue-50 text-blue-700 before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-blue-600 before:content-[''] dark:bg-slate-800 dark:text-blue-400 dark:before:bg-blue-400" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"}`}>
                <TabIcon className="size-4 shrink-0" />{label}
              </button>)}
          </nav>}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {locations ? <>
          <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-6 py-3 dark:border-slate-750">
            <Button variant="ghost" size="icon-sm" aria-label={tt.settingsPage.back} className="-ml-2" onClick={() => setLocations(false)}><ArrowLeftIcon /></Button>
            <h2 className="truncate text-sm font-semibold">{tt.settingsPage.modelLocations}</h2>
          </div>
          <ModalBody>
            <ErrorBoundary
              resetKey="locations"
              title={tt.settingsPage.sectionError}
              description={tt.settingsPage.sectionErrorDesc}
              actionLabel={tt.settingsPage.tryAgain}
            >
              <ModelLocationsView />
            </ErrorBoundary>
          </ModalBody>
        </> : <ModalBody>
          <ErrorBoundary
            resetKey={tab}
            title={tt.settingsPage.sectionError}
            description={tt.settingsPage.sectionErrorDesc}
            actionLabel={tt.settingsPage.tryAgain}
          >
            {tab === "general" && <><ThisMachine /><div className="mt-4" /><SettingsStatus observation={observation} /><SettingsGroup><ThemeRow /><LanguageRow /><LaunchAtLoginRow /><HuggingFaceRow /><ModelSourceRow /></SettingsGroup></>}
            {tab === "chat" && <ChatModelSettings onOpenModels={() => { onClose(); navigate("models") }} />}
            {tab === "storage" && <SettingsGroup><ModelStorageRow /><ModelLocationsRow onManage={() => setLocations(true)} /></SettingsGroup>}
            {tab === "network" && <SettingsGroup><NetworkAccessRows /></SettingsGroup>}
            {tab === "usage" && <ServingUsage />}
            {tab === "about" && <><SettingsGroup><AboutRow /><VersionRow /></SettingsGroup>{remote && <SettingsGroup label={tt.settingsPage.thisBrowser}><SignOutRow /></SettingsGroup>}</>}
          </ErrorBoundary>
        </ModalBody>}
        <RestartRequiredBar className="px-6 py-3" />
      </div>
    </div>
  </AppModal>
}
export function App() {
  const session = useSession()
  const observation = useServiceObservation()
  const page = useAtomValue(session.page)
  const main = useAtomValue(session.mainPage)
  const visit = useAtomValue(session.visit)
  const known = useAtomValue(session.onboardingPending)
  useEffect(() => { if (Option.isSome(known)) recordOnboardingCompleted(!known.value) }, [known])
  const onboarding = Option.getOrElse(known, () => !onboardingCompletedHere())
  const navigate = useNavigate()
  const service = Result.isSuccess(observation.service) ? observation.service.value : null
  const sidebarServiceState: SidebarServiceState = service?._tag === "Ready" ? "ready"
    : (service === null && !Result.isFailure(observation.service)) || service?._tag === "Starting" ? "starting"
    : "unavailable"
  const platform = Option.getOrUndefined(Option.map(session.clientWindow, window => window.platform))
  return <><HostNotices /><QuitFailureDialog />{service?._tag === "Ready" && (onboarding || main !== "models") && <PopularModelsPreloader />}{onboarding && <OnboardingScreen />}<SidebarUpdateProvider><AppShell page={main} navigate={navigate} platform={platform} serviceState={sidebarServiceState} footer={<RestartRequiredBar />}>
      {service?._tag === "Unreachable" ? <CannotReachMagnitude />
      : service?._tag === "Reconnecting" ? <ReconnectingToMagnitude />
      : service?._tag === "Failed" || service?._tag === "CleanupFailed" ? <MagnitudeCouldNotStart service={service} canRetry={observation.canRetry} onOpenStatus={() => navigate("settings")} />
      : service?._tag === "Starting" && service.retry ? <MagnitudeStartupRetrying retry={service.retry} onOpenStatus={() => navigate("settings")} />
      : main === "chat" ? <ChatPage observation={observation} />
      : main === "connections" ? <><h1 className={`${pageLayout.pageTitle} mb-6`}>{t().connections.title}</h1><Connections serviceReady={service?._tag === "Ready"} selectedModel={Option.none()} /></>
      : <ModelsPage key={visit} observation={observation} occluded={onboarding} />}
    </AppShell>
    {page !== main && <SettingsModal key={page} observation={observation} initial={settingsTabFor(page)} onClose={() => navigate(main)} />}
  </SidebarUpdateProvider></>
}
/** Shown while a browser's own retries run after its connection drops, as it does when ModelDock restarts. */
function ReconnectingToMagnitude() {
  return <ErrorNotice className="mt-8" severity="info" title={t().settingsPage.reconnecting}
    description={t().settingsPage.reconnectingDesc} />
}
/** Shown while startup hit a retriable failure (e.g. corporate TLS CA or proxy error) instead of infinite skeletons. */
export function MagnitudeStartupRetrying({ retry, onOpenStatus }: {
  readonly retry: StartupRetry
  readonly onOpenStatus: () => void
}) {
  const now = useRetryNowMillis(true)
  return <ErrorNotice className="mt-8" severity="warning"
    title={t().modelsPage.startingTrouble}
    description={formatStartupRetryDescription(retry, now)}
    actions={<NoticeAction onClick={onOpenStatus}>{t().settingsPage.seeStatus}</NoticeAction>} />
}
/**
 * In place of the page when the desktop's service failed to start: every request would fail the same way, so one
 * notice says why, with the first line of the failure (Settings → General shows all of it), and offers a retry.
 */
function MagnitudeCouldNotStart({ service, canRetry, onOpenStatus }: {
  service: Extract<ServiceView, { readonly _tag: "Failed" | "CleanupFailed" }>
  canRetry: boolean
  onOpenStatus: () => void
}) {
  const session = useSession()
  const retry = useAtomSet(session.retryService)
  const retrying = useAtomValue(session.retryService)
  const reason = service.message.split("\n").map(line => line.trim()).find(line => line !== "") ?? ""
  return <ErrorNotice className="mt-8"
    title={service._tag === "CleanupFailed" ? t().settingsPage.cleanupFailedTitle : t().modelsPage.serviceCouldntStart}
    description={service._tag === "CleanupFailed" ? t().settingsPage.cleanupFailedDesc : reason.length > 240 ? `${reason.slice(0, 240)}…` : reason || undefined}
    actions={<>
      {service._tag === "Failed" && canRetry && <NoticeAction disabled={retrying.waiting} onClick={() => retry()}>{retrying.waiting ? t().settingsPage.retryingShort : t().common.retry}</NoticeAction>}
      <NoticeAction onClick={onOpenStatus}>{t().settingsPage.seeStatus}</NoticeAction>
    </>} />
}
/** A browser cannot restart the service; it keeps retrying in the background, and Reconnect tries at once. */
function CannotReachMagnitude() {
  const attempt = useReconnectAttempt()
  const reconnectAction = useMemo(() => Atom.fn((_: void) => attempt), [attempt])
  const reconnect = useAtomSet(reconnectAction)
  const reconnecting = useAtomValue(reconnectAction)
  return <ErrorNotice className="mt-8" title={t().modelsPage.cannotReach}
    description={t().settingsPage.cannotReachDesc}
    actions={<NoticeAction disabled={reconnecting.waiting} onClick={() => reconnect()}>{t().settingsPage.reconnect}</NoticeAction>} />
}
/** Electron main couldn't confirm background work stopped while quitting; the user decides what happens next. */
function QuitFailureDialog() {
  const session = useSession()
  const open = useAtomValue(session.quitFailed)
  const resolve = useAtomSet(session.resolveQuitFailure)
  const resolving = useAtomValue(session.resolveQuitFailure)
  return <AlertDialog open={open} onOpenChange={next => { if (!next && open) resolve("KeepOpen") }}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{t().settingsPage.quitFailedTitle}</AlertDialogTitle>
        <AlertDialogDescription>{t().settingsPage.quitFailedDesc}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={resolving.waiting} onClick={() => resolve("KeepOpen")}>{t().settingsPage.keepOpen}</AlertDialogCancel>
        <Button variant="outline" disabled={resolving.waiting} onClick={() => resolve("ForceQuit")}>{t().settingsPage.forceQuit}</Button>
        <AlertDialogAction disabled={resolving.waiting} onClick={() => resolve("RetryQuit")}>{t().settingsPage.retryQuit}</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}
export function AppShell({ page, navigate, platform, serviceState, footer, children }: { page: MainPage; navigate?: (page: ApplicationPage) => void; platform: string | undefined; serviceState?: SidebarServiceState; footer?: ReactNode; children: ReactNode }) {
  const narrow = useNarrowViewport()
  const [open, setOpen] = useState(false)
  useEffect(() => { if (!narrow) setOpen(false) }, [narrow])
  // Only the navigation chrome changes across `md`; the page stays mounted, so resizing keeps its state.
  return <div className={narrow ? "relative flex h-screen flex-col bg-slate-50 font-sans text-slate-900 dark:bg-slate-925 dark:text-slate-200" : "relative flex h-screen bg-slate-50 font-sans text-slate-900 dark:bg-slate-925 dark:text-slate-200"}>
    {narrow ? <NarrowBar open={open} onOpen={() => setOpen(true)} /> : <DockedSidebar page={page} navigate={navigate} platform={platform} serviceState={serviceState} />}
    <div className="flex min-h-0 min-w-0 flex-1 flex-col" inert={narrow && open}>
      <main key={page} className="min-h-0 flex-1 overflow-y-auto">
        <div data-page-content className={page === "chat" ? `mx-auto flex h-full w-full max-w-[min(100%,72rem)] flex-col px-4 pb-0 pt-5 md:px-10 ${platform === "win32" ? "md:pt-14" : "md:pt-9"}` : narrow ? "mx-auto w-full max-w-6xl px-4 pb-8 pt-5" : `mx-auto w-[calc(100vw-224px)] max-w-[min(100%,72rem)] px-10 pb-9 ${platform === "win32" ? "pt-14" : "pt-9"}`}>
          {children}
        </div>
      </main>
      {footer}
    </div>
    {narrow && open && <NavigationDrawer page={page} navigate={navigate} serviceState={serviceState} onClose={() => setOpen(false)} />}
  </div>
}
/** Models on this computer: installed, external, or downloading. */
const modelsOnComputer = (state: LocalModelsState) =>
  state.models.filter(model => Option.isSome(model.origin) || model.acquisitionState._tag !== "NotInstalled").length
/** A page tab at the top of the sidebar, as main's sidebar drew them: icon and name, highlighted while its page shows. */
function NavTab({ label, name, icon, current, onClick, status }: { label: string; name?: string; icon: ReactNode; current: boolean; onClick?: () => void; status?: ReactNode }) {
  return <Button variant="unstyled" disabled={!onClick} onClick={onClick} aria-label={name} aria-current={current ? "page" : undefined}
    className={`group relative inline-flex h-10 items-center justify-start gap-3 rounded-lg px-3 text-left text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:pointer-events-none disabled:opacity-50 ${current ? "bg-blue-50 text-blue-700 before:absolute before:left-0 before:top-1/2 before:h-5 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-blue-600 before:content-[''] dark:bg-slate-800 dark:text-blue-400 dark:before:bg-blue-400" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"}`}>
    {icon}{label}
    {status !== undefined && <span className="ml-auto inline-flex size-4 shrink-0 items-center justify-center text-blue-500">{status}</span>}
  </Button>
}
/** The Chat tab, with room at its end for its status; before the window reaches the service it shows none. */
function ChatTab({ page, onClick }: { page: MainPage; onClick?: (() => void) | undefined }) {
  return <NavTab label={t().nav.chat} icon={<ChatCircleIcon className="size-4 shrink-0" />} current={page === "chat"} {...(onClick ? { onClick } : {})}
    status={onClick ? <ChatTabStatus page={page} /> : null} />
}
/** The Models tab, with how many models are on this computer; before the window reaches the service it shows without a count and can't be opened yet. */
function ModelsTab({ current, onClick }: { current: boolean; onClick?: () => void }) {
  return onClick ? <CountedModelsTab current={current} onClick={onClick} /> : <ModelsTabView current={current} count={Option.none()} />
}
function CountedModelsTab({ current, onClick }: { current: boolean; onClick: () => void }) {
  return <ModelsTabView current={current} count={useLocalModelsSelector(modelsOnComputer, Equivalence.number)} onClick={onClick} />
}
function ModelsTabView({ current, count, onClick }: { current: boolean; count: Option.Option<number>; onClick?: () => void }) {
  const tt = t()
  return <NavTab label={tt.nav.models} name={Option.match(count, { onNone: () => tt.nav.models, onSome: value => value > 0 ? `${tt.nav.models}，${value} 个在本机` : tt.nav.models })} current={current} onClick={onClick} icon={
    <span className="relative inline-flex">
      <CubeIcon className="size-4 shrink-0" />
      {Option.isSome(count) && count.value > 0 && <span aria-hidden="true" className={`absolute -top-1.5 -right-2 min-w-4 rounded-full bg-slate-200 px-1 text-center text-[10px] leading-4 font-semibold tabular-nums text-slate-700 ring-2 dark:bg-slate-700 dark:text-slate-100 ${current ? "ring-blue-50 dark:ring-slate-800" : "ring-slate-50 group-hover:ring-slate-100 dark:ring-slate-925 dark:group-hover:ring-slate-800"}`}>{count.value}</span>}
    </span>} />
}
function BarButton({ label, icon: BarIcon, onClick }: { label: string; icon: Icon; onClick?: () => void }) {
  return <ActionTooltip label={label} trigger={
    <button type="button" aria-label={label} disabled={!onClick} onClick={onClick}
      className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-500 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-100">
      <BarIcon className="size-[18px]" />
    </button>} />
}
/** Docs, in the sidebar's bar: it opens the usage guide that ships with the app, with no website involved. */
function DocsLink({ onNavigate }: { onNavigate?: () => void }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" onClick={() => { setOpen(true); onNavigate?.() }}
      className="group inline-flex items-center gap-2 rounded-sm px-2 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-blue-500">
      <BookOpenIcon className="size-4 shrink-0 text-slate-500 dark:text-slate-400" />
      <span className="inline-flex items-center gap-1 border-b border-transparent text-slate-600 group-hover:border-current group-hover:text-slate-900 dark:text-slate-300 dark:group-hover:text-white">{t().modelsPage.docs}</span>
    </button>
    {open && <DocsDialog onClose={() => setOpen(false)} />}
  </>
}
/** The sidebar: the Models, Connections and Chat tabs, the recent chats, the update when there is one, then a bar with Docs and Settings. */
function Navigation({ page, navigate, onNavigate, serviceState }: { page: MainPage; navigate?: (page: ApplicationPage) => void; onNavigate?: () => void; serviceState?: SidebarServiceState }) {
  const open = navigate && ((target: ApplicationPage) => () => { navigate(target); onNavigate?.() })
  return <nav id="desktop-navigation" className="flex min-h-0 flex-1 flex-col">
    <div className="flex shrink-0 flex-col gap-2 px-4">
      <ModelsTab current={page === "models"} onClick={open?.("models")} />
      <NavTab label={t().nav.connections} icon={<PlugIcon className="size-4 shrink-0" />} current={page === "connections"} onClick={open?.("connections")} />
      <ChatTab page={page} onClick={open?.("chat")} />
    </div>
    <div className="mt-2 flex min-h-0 flex-1 flex-col px-4">
      <SidebarChats page={page} navigate={navigate} onNavigate={onNavigate} serviceState={serviceState ?? (navigate ? "ready" : "unavailable")} />
    </div>
    <div className="flex shrink-0 items-center justify-between gap-1 border-t border-slate-200 px-3 pt-2.5 dark:border-slate-750">
      <DocsLink onNavigate={onNavigate} />
      <BarButton label={t().nav.settings} icon={GearSixIcon} onClick={open?.("settings")} />
    </div>
  </nav>
}
/** Below `md`: a top bar that opens a navigation drawer over the page, closed by default. */
function NarrowBar({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  return <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white/85 px-4 backdrop-blur-sm dark:border-slate-750 dark:bg-slate-925/85" inert={open}>
    <button type="button" className="inline-flex size-10 items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:text-slate-300 dark:hover:bg-slate-800" aria-label={t().settingsPage.openNavigation} aria-expanded={open} aria-controls="desktop-navigation" onClick={onOpen}>
      <SidebarSimpleIcon className="size-5" />
    </button>
    <span className="flex items-center gap-2 font-heading text-base font-semibold"><MagnitudeMark className="h-7 w-7 shrink-0" />ModelDock</span>
  </header>
}
export function NavigationDrawer({ page, navigate, serviceState, onClose }: { page: MainPage; navigate?: (page: ApplicationPage) => void; serviceState?: SidebarServiceState; onClose: () => void }) {
  return <div className="fixed inset-0 z-50 flex" onKeyDown={event => { if (event.key === "Escape") onClose() }}>
    <button type="button" aria-label={t().settingsPage.closeNavigation} className="absolute inset-0 cursor-default bg-black/45 dark:bg-black/70" onClick={onClose} />
    <aside aria-label={t().settingsPage.navigation} className="relative flex h-full w-64 max-w-[85vw] flex-col border-r border-slate-200 bg-white pb-3 pt-4 shadow-xl dark:border-slate-750 dark:bg-slate-900 motion-safe:animate-[slide-in-left_150ms_ease-out]">
      <div className="mb-6 flex h-10 items-center justify-between px-4">
        <span className="flex items-center gap-3 px-3 font-heading text-base font-semibold"><MagnitudeMark className="h-8 w-8 shrink-0" />ModelDock</span>
        <button type="button" autoFocus className="inline-flex size-10 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:bg-slate-800" aria-label={t().settingsPage.closeNavigation} onClick={onClose}><XIcon className="size-5" /></button>
      </div>
      <Navigation page={page} navigate={navigate} onNavigate={onClose} serviceState={serviceState} />
    </aside>
  </div>
}
/** From `md` up: the collapsible sidebar with the window's integrated controls and drag regions. */
function DockedSidebar({ page, navigate, platform, serviceState }: { page: MainPage; navigate?: (page: ApplicationPage) => void; platform: string | undefined; serviceState?: SidebarServiceState }) {
  const [collapsed, setCollapsed] = useState(false)
  const updatePending = useSidebarUpdate().update._tag !== "None"
  const integratedControls = platform === "darwin" || platform === "win32"
  const sidebarWidth = collapsed ? 0 : 224
  return <>
    {integratedControls && <div aria-hidden="true" data-window-drag-region style={{ left: sidebarWidth }} className="absolute right-0 top-0 z-50 h-8 select-none transition-[left] duration-250 ease-in-out motion-reduce:transition-none [-webkit-app-region:drag]" />}
    <div data-window-drag-region={integratedControls ? "" : undefined} style={{ width: collapsed ? (platform === "darwin" ? 128 : 64) : sidebarWidth }} className={`absolute left-0 top-0 z-50 flex h-[42px] items-center justify-end px-4 transition-[width] duration-250 ease-in-out motion-reduce:transition-none ${integratedControls ? "select-none [-webkit-app-region:drag]" : ""}`}>
      <button type="button" className="relative inline-flex size-6 items-center justify-center rounded-sm text-slate-500 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:text-slate-100 [-webkit-app-region:no-drag]" aria-label={collapsed ? (updatePending ? "Expand sidebar, update available" : "Expand sidebar") : "Collapse sidebar"} aria-expanded={!collapsed} aria-controls="desktop-navigation" onClick={() => setCollapsed(value => !value)}>
        <SidebarSimpleIcon className="size-5" />
        {collapsed && updatePending && <span data-update-dot aria-hidden="true" className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-blue-500 ring-2 ring-slate-50 dark:ring-slate-925" />}
      </button>
    </div>
    <aside aria-hidden={collapsed} inert={collapsed} style={{ width: sidebarWidth }} className="shrink-0 overflow-hidden bg-white transition-[width] duration-250 ease-in-out motion-reduce:transition-none dark:bg-slate-900">
      <div className={`flex h-full w-56 flex-col border-r border-slate-200 pt-10 pb-3 transition-transform duration-250 ease-in-out motion-reduce:transition-none dark:border-slate-750 ${collapsed ? "-translate-x-full" : "translate-x-0"}`}>
      <div className="mb-8 mt-4 flex h-8 shrink-0 items-center gap-3 px-7 font-heading text-base font-semibold">
        <MagnitudeMark className="h-8 w-8 shrink-0" />ModelDock
      </div>
      <Navigation page={page} navigate={navigate} serviceState={serviceState} />
      </div>
    </aside>
  </>
}
