import { Option } from "effect"
import type { MachineMeasurement, MachineMeasurementPhase } from "@magnitudedev/sdk"
import { t } from "@/i18n/language-store"

export const hardwareBenchmarkTitle = () => t().modelsPage.benchmarkTitle

const phaseSubtitle = (phase: MachineMeasurementPhase): string => {
  const copy = t().modelsPage
  switch (phase) {
    case "Baseline": return copy.benchTestBaseline
    case "MemoryAndStorage": return copy.benchTestMemory
    case "TokenGeneration": return copy.benchTestTokenGeneration
    case "PromptProcessing": return copy.benchTestPromptProcessing
    case "LongContextAttention": return copy.benchTestLongContext
  }
}

/** Shared status view for the hardware benchmark across onboarding and the Models empty state. */
export interface HardwareBenchmarkView {
  readonly title: string
  readonly subtitle: string
  readonly percent: number | null
  readonly fraction: number | null
  readonly failed: boolean
}

const retryLabel = (retryAt: number): string => {
  const formatted = new Date(retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
  return t().modelsPage.benchRetrying.replace("{time}", formatted)
}

/**
 * Standardized benchmark state while recommendations are still settling. Returns `null` once recommendations are
 * complete.
 */
export const hardwareBenchmarkView = (
  measurement: MachineMeasurement | null,
  complete: boolean,
  hasGpu = true,
): HardwareBenchmarkView | null => {
  if (complete) return null
  if (measurement === null) {
    return {
      title: hardwareBenchmarkTitle(),
      subtitle: phaseSubtitle("Baseline"),
      percent: 0,
      fraction: 0,
      failed: false,
    }
  }
  switch (measurement._tag) {
    case "Unmeasured":
      return {
        title: hardwareBenchmarkTitle(),
        subtitle: hasGpu ? t().modelsPage.benchWaitingGpu : t().modelsPage.benchWaitingMachine,
        percent: null,
        fraction: null,
        failed: false,
      }
    case "Measuring": {
      const progress = Option.getOrNull(measurement.progress)
      const fraction = progress ? Math.min(1, Math.max(0, progress.completed / progress.total)) : 0
      return {
        title: hardwareBenchmarkTitle(),
        subtitle: progress ? phaseSubtitle(progress.phase) : phaseSubtitle("Baseline"),
        percent: Math.round(fraction * 100),
        fraction,
        failed: false,
      }
    }
    case "Measured":
      return {
        title: hardwareBenchmarkTitle(),
        subtitle: t().modelsPage.benchRanking,
        percent: 100,
        fraction: 1,
        failed: false,
      }
    case "Failed":
      return {
        title: hardwareBenchmarkTitle(),
        subtitle: retryLabel(measurement.retryAt),
        percent: null,
        fraction: null,
        failed: true,
      }
  }
}
