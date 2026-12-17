import type { LanguagePreference, OwnedServiceState } from "@magnitudedev/sdk/desktop-host"
import type { ModelLoadStage } from "@magnitudedev/sdk"
import { formatModelLoadPercentage } from "@magnitudedev/client-common"
import type { ApplicationPage, ModelTrayModelState, ModelTrayPhase, ModelTrayPresentation } from "@magnitudedev/client-common"

/** The id of the model line when it shows an active model: the item a native row replaces. */
export const MODEL_STATUS_ITEM = "model-status"

interface TrayActions {
  readonly open: (page?: ApplicationPage) => void
  readonly stopModel: () => void
  readonly quit: () => void
}

interface TrayWords {
  readonly serviceRunning: string
  readonly serviceAttention: string
  readonly serviceStopping: string
  readonly serviceStarting: string
  readonly modelReading: string
  readonly modelEmpty: string
  readonly modelUnavailable: string
  readonly windowUnavailable: string
  readonly open: string
  readonly models: string
  readonly settings: string
  readonly stopModel: string
  readonly quit: string
  readonly stages: Record<ModelLoadStage, string>
  readonly loaded: string
  readonly stopping: string
}

/** The tray's own wording, so a native surface reads in the language chosen in the app. */
const WORDS: Record<LanguagePreference, TrayWords> = {
  en: {
    serviceRunning: "Service running",
    serviceAttention: "Service needs attention",
    serviceStopping: "Stopping ModelDock…",
    serviceStarting: "Service starting…",
    modelReading: "Reading model status…",
    modelEmpty: "No model loaded",
    modelUnavailable: "Model status unavailable",
    windowUnavailable: "Window unavailable · Open ModelDock to retry",
    open: "Open ModelDock",
    models: "Models",
    settings: "Settings",
    stopModel: "Stop Model",
    quit: "Quit ModelDock",
    stages: {
      queued: "Waiting",
      preparing: "Preparing",
      compiling: "Compiling",
      optimizing: "Optimizing",
      initializing: "Initializing",
      loading_weights: "Loading",
      finalizing: "Finalizing",
    },
    loaded: "Loaded",
    stopping: "Stopping",
  },
  "zh-Hans": {
    serviceRunning: "服务运行中",
    serviceAttention: "服务需要处理",
    serviceStopping: "正在停止 ModelDock…",
    serviceStarting: "服务启动中…",
    modelReading: "正在读取模型状态…",
    modelEmpty: "未加载模型",
    modelUnavailable: "模型状态不可用",
    windowUnavailable: "窗口不可用 · 打开 ModelDock 重试",
    open: "打开 ModelDock",
    models: "模型",
    settings: "设置",
    stopModel: "停止模型",
    quit: "退出 ModelDock",
    stages: {
      queued: "等待中",
      preparing: "准备中",
      compiling: "编译中",
      optimizing: "优化中",
      initializing: "初始化中",
      loading_weights: "加载中",
      finalizing: "收尾中",
    },
    loaded: "已加载",
    stopping: "停止中",
  },
}

const phaseWord = (phase: ModelTrayPhase, words: TrayWords): string =>
  phase._tag === "Load" ? words.stages[phase.stage] : phase._tag === "Loaded" ? words.loaded : words.stopping

/** The word the tray shows for a model's phase. */
export const trayPhaseWord = (phase: ModelTrayPhase, language: LanguagePreference): string => phaseWord(phase, WORDS[language])

/** The model line's text, as the tray words it. */
export const trayModelLine = (state: typeof ModelTrayModelState.Type, language: LanguagePreference): string => {
  const words = WORDS[language]
  switch (state._tag) {
    case "Active": return [
      state.model,
      phaseWord(state.phase, words),
      state.detail._tag === "Progress" ? formatModelLoadPercentage(state.detail.fraction) : undefined,
      state.detail._tag === "Memory" ? state.detail.text : undefined,
    ].filter(part => part !== undefined).join(" · ")
    case "Reading": return words.modelReading
    case "Empty": return words.modelEmpty
    case "Unavailable": return words.modelUnavailable
    case "WindowUnavailable": return words.windowUnavailable
  }
}

/** Every phase word the model line can show, so a native row can hold room for the widest. */
export const trayModelPhases = (language: LanguagePreference): ReadonlyArray<string> => {
  const words = WORDS[language]
  return [...Object.values(words.stages), words.loaded, words.stopping]
}

const serviceLine = (service: OwnedServiceState["_tag"] | "Unknown", words: TrayWords): string =>
  service === "Ready" ? words.serviceRunning
    : service === "Failed" || service === "CleanupFailed" ? words.serviceAttention
    : service === "Stopping" || service === "Stopped" ? words.serviceStopping
    : words.serviceStarting

export const buildTrayMenu = (state: {
  readonly service: OwnedServiceState["_tag"] | "Unknown"
  readonly model: typeof ModelTrayPresentation.Type
  readonly language: LanguagePreference
}, actions: TrayActions) => {
  const words = WORDS[state.language]
  const modelRow = state.service === "Ready"
    ? { ...(state.model.state._tag === "Active" ? { id: MODEL_STATUS_ITEM } : {}), label: trayModelLine(state.model.state, state.language), enabled: false }
    : { label: words.modelUnavailable, enabled: false }
  return [
    { label: serviceLine(state.service, words), enabled: false },
    modelRow,
    { type: "separator" as const },
    { label: words.open, click: () => actions.open() },
    { label: words.models, click: () => actions.open("models") },
    { label: words.settings, click: () => actions.open("settings") },
    ...(state.service === "Ready" && state.model.canStop ? [{ label: words.stopModel, click: actions.stopModel }] : []),
    { type: "separator" as const },
    { label: words.quit, click: actions.quit },
  ]
}
