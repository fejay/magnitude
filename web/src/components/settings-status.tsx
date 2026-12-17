import { useMemo } from "react"
import { Atom, Result, useAtomSet, useAtomValue } from "@effect-atom/atom-react"
import { Option } from "effect"
import { CircleNotchIcon, XIcon } from "@phosphor-icons/react"
import {
  activeLocalModel, formatLocalModelDisplayName, formatModelLoadPercentage,
  isMeasuredModelLoadStage, residentModelAllocation, useLocalInferenceHardware, useLocalModels, useLocalModelMutations, useLocalModelStopStatus,
} from "@magnitudedev/client-common"
import type { ModelInstanceAllocation, ModelLoadStage } from "@magnitudedev/sdk"
import { useSession } from "../session"
import { formatStartupRetryDescription, useReconnectAttempt, useRetryNowMillis, type ServiceObservation } from "../service-view"
import { Button } from "./ui/button"
import { ErrorNotice } from "./error-notice"
import { ModelLogo } from "./model-logo"
import { t } from "@/i18n/language-store"
import { SkeletonLine } from "./page-skeletons"
import { MemoryFigures, type ActivePlacementSummary } from "./memory-breakdown"
import { serviceIndicator } from "./service-indicator"

const loadLabels: Record<ModelLoadStage, string> = {
  queued: "Waiting for memory",
  preparing: "Preparing model",
  compiling: "Compiling kernels",
  optimizing: "Optimizing model",
  initializing: "Loading kernels",
  loading_weights: "Loading weights",
  finalizing: "Finalizing model",
}

export function SettingsStatus({ observation }: { observation: ServiceObservation }) {
  const session = useSession()
  const models = useLocalModels()
  const hardware = useLocalInferenceHardware()
  const { stop } = useLocalModelMutations()
  const stopping = useLocalModelStopStatus()
  const retry = useAtomSet(session.retryService)
  const retrying = useAtomValue(session.retryService)
  const attempt = useReconnectAttempt()
  const reconnectAction = useMemo(() => Atom.fn((_: void) => attempt), [attempt])
  const reconnect = useAtomSet(reconnectAction)
  const reconnecting = useAtomValue(reconnectAction)
  const service = Result.isSuccess(observation.service) ? observation.service.value : null
  const startupRetry = service?._tag === "Starting" ? service.retry : undefined
  const retryNow = useRetryNowMillis(startupRetry !== undefined)
  const ready = service?._tag === "Ready"
  const unavailable = service?._tag === "Failed" || service?._tag === "CleanupFailed" || service?._tag === "Unreachable" || Result.isFailure(observation.service)
  const reading = (!service && !unavailable) || (ready && Result.isInitial(models))
  const active = ready && Result.isSuccess(models) ? Option.getOrUndefined(activeLocalModel(models.value)) : undefined
  const residency = active?.residency
  const loading = residency?._tag === "Requested" || residency?._tag === "Loading"
  const activity = residency?._tag === "Requested" ? "Preparing model"
    : residency?._tag === "Loading" ? loadLabels[residency.stage]
    : residency?._tag === "Stopping" ? "Stopping model" : null
  const fraction = residency?._tag === "Loading" && isMeasuredModelLoadStage(residency.stage) ? residency.fraction : null
  const indicator = serviceIndicator({ ready, unavailable, modelActive: active !== undefined })
  const serviceLabel = ready ? t().settingsPage.serviceRunning : unavailable ? t().settingsPage.serviceUnavailable
    : service?._tag === "Reconnecting" ? t().settingsPage.reconnectingTitle : t().settingsPage.serviceStarting
  const title = active ? formatLocalModelDisplayName(active.model)
    : unavailable ? t().settingsPage.modelDockUnavailable
    : service?._tag === "Reconnecting" ? t().settingsPage.reconnectingTitle
    : !ready ? t().settingsPage.startingApp
    : Result.isFailure(models) ? t().settingsPage.modelStatusUnavailable
    : t().settingsPage.noModelLoaded
  const resident = residency === undefined ? Option.none() : residentModelAllocation(residency)
  const allocation: Option.Option<ModelInstanceAllocation> | null = !ready || !Result.isSuccess(models) ? null
    : Option.isSome(resident) || residency === undefined ? resident : null
  const pendingLabel = unavailable || Result.isFailure(models) ? t().settingsPage.unavailableShort : loading ? t().settingsPage.availableOnceLoaded
    : residency?._tag === "Stopping" ? t().settingsPage.releasingMemory : t().settingsPage.waitingForService
  const placement: ActivePlacementSummary | null = useMemo(() => {
    if (residency?._tag !== "Ready" || !Result.isSuccess(hardware)) return null
    const hw = hardware.value
    const discreteGpus = hw.memoryDomains.filter(domain => domain.kind === "PhysicalDevice")
    if (discreteGpus.length < 2) return null
    const mesh = residency.mesh
    const activeGpuCount = residency.devices?.length ?? mesh?.gpuCount ?? 1
    const splitPercents = mesh?.splitPercents ?? []
    const domainShares: Record<string, number> = {}
    if (activeGpuCount > 1 && splitPercents.length > 1) {
      const equal = splitPercents.every(p => p === splitPercents[0])
      if (!equal) {
        const activeDeviceIds = mesh?.devices ?? residency.devices?.map(d => d.deviceId) ?? []
        activeDeviceIds.forEach((deviceId, index) => {
          const share = splitPercents[index]
          if (share === undefined) return
          const acc = hw.accelerators.find(a => a.executors.some(e => e.deviceId === deviceId))
          const exec = acc?.executors.find(e => e.deviceId === deviceId)
          const vramDomain = exec?.memoryDomainIds.find(id =>
            hw.memoryDomains.some(d => d.memoryDomainId === id && d.kind === "PhysicalDevice"),
          )
          if (vramDomain) domainShares[vramDomain] = share
        })
      }
    }
    const interconnect = mesh?.interconnect ?? hw.interconnect ?? null
    return {
      activeGpuCount,
      totalGpuCount: discreteGpus.length,
      ...(splitPercents.length > 0 ? { splitPercents } : {}),
      ...(Object.keys(domainShares).length > 0 ? { domainShares } : {}),
      interconnect,
      ...(mesh?.singleGpuReason ? { singleGpuReason: mesh.singleGpuReason } : {}),
    }
  }, [residency, hardware])
  return <section aria-label={t().settingsPage.statusTitle} className="mt-7">
    <h2 className="mb-2 px-1 text-xs font-medium uppercase tracking-wide text-slate-500">{t().settingsPage.statusTitle}</h2>
    <div className="settings-status-card" aria-busy={reading}>
      <div className="settings-status-top">
        <div className="settings-status-model">
          {reading ? <SkeletonLine className="h-5 w-52" /> : <span className="settings-status-name" title={title}>
            {active && <ModelLogo model={active.model} className="settings-status-logo" />}{title}
          </span>}
          {indicator && <span role="img" aria-label={serviceLabel} title={serviceLabel} className={`settings-service-indicator is-${indicator}`}>
            {indicator === "failed" ? <XIcon weight="bold" /> : indicator === "ready" ? <span /> : <CircleNotchIcon className="motion-safe:animate-spin" />}
          </span>}
        </div>
        <div className="settings-status-controls">
          {activity && <span className="settings-status-activity" role="status"><CircleNotchIcon aria-hidden="true" className="motion-safe:animate-spin" /><span>{activity}</span>{fraction !== null && <strong>{formatModelLoadPercentage(fraction)}</strong>}</span>}
          {active && <Button size="sm" variant="outline" className="settings-status-action" disabled={stopping.pending || residency?._tag === "Stopping"} onClick={() => stop()}>{loading ? "Cancel" : "Stop model"}</Button>}
          {service?._tag === "Failed" && observation.canRetry && <Button size="sm" variant="outline" disabled={retrying.waiting} onClick={() => retry()}>{t().settingsPage.retryService}</Button>}
          {(service?._tag === "Unreachable" || service?._tag === "Reconnecting") && <Button size="sm" variant="outline" disabled={reconnecting.waiting} onClick={() => reconnect()}>Reconnect</Button>}
        </div>
      </div>
      <MemoryFigures allocation={allocation} hardware={Result.value(hardware)} reading={reading} pendingLabel={pendingLabel} {...(placement ? { placement } : {})} />
      <div className="empty:hidden space-y-2 px-4 pb-3">
        {startupRetry && <ErrorNotice severity="warning" title={t().modelsPage.startingTrouble} description={formatStartupRetryDescription(startupRetry, retryNow)} />}
        {service && "message" in service && <ErrorNotice title={service._tag === "CleanupFailed" ? "Couldn’t confirm the service has stopped" : "The service couldn’t start"} description={service._tag === "CleanupFailed" ? "Some background work may still be running. Quit ModelDock to retry cleanup." : service.message} />}
        {Result.isFailure(observation.service) && <ErrorNotice title={t().settingsPage.readServiceFailed} description={t().settingsPage.readServiceFailedDesc} />}
        {service?._tag === "Unreachable" && <ErrorNotice title={t().modelsPage.cannotReach} description={t().settingsPage.cannotReachStatusDesc} />}
        {Result.isFailure(models) && ready && <ErrorNotice title={t().settingsPage.readModelFailed} description={t().settingsPage.readModelFailedDesc} />}
        {Option.isSome(stopping.failure) && <ErrorNotice title={t().settingsPage.couldntStopModel} description={stopping.failure.value} />}
        {Result.isFailure(retrying) && !retrying.waiting && <ErrorNotice title={t().settingsPage.couldntRetryService} description={t().settingsPage.retryOrRestart} />}
        {Result.isFailure(reconnecting) && !reconnecting.waiting && <ErrorNotice title={t().settingsPage.couldntReconnect} description={t().settingsPage.couldntReconnectDesc} />}
        {Option.isSome(observation.tray) && observation.tray.value._tag === "Unavailable" && <ErrorNotice severity="warning" title={t().settingsPage.trayUnavailable} description={t().settingsPage.trayUnavailableDesc} />}
      </div>
    </div>
  </section>
}
