import { createRequire } from "node:module"
import { Data, Effect, Option } from "effect"
import type { ModelTrayDetail } from "@magnitudedev/client-common"

class TrayStatusRowUnavailable extends Data.TaggedError("TrayStatusRowUnavailable")<{ readonly message: string }> {}

/** One update of the live row: the tray's own wording for the phase, and what the row shows beside it. */
export interface TrayStatusRowUpdate {
  readonly model: string
  readonly phase: string
  readonly detail: typeof ModelTrayDetail.Type
}

/**
 * The tray menu's model line as a live native row, which only macOS provides: it keeps updating
 * while the menu is open. Elsewhere the line is the menu item's plain label.
 */
export interface TrayStatusRow {
  /** The next menu built carries the row at `index`. */
  readonly expect: (index: number) => void
  readonly present: (row: TrayStatusRowUpdate) => void
  /** The phase words the row must hold room for, replaced when the tray's language changes. */
  readonly configure: (phases: ReadonlyArray<string>) => void
}

interface TrayStatusBindings {
  readonly configureTrayStatus: (phases: ReadonlyArray<string>) => void
  readonly expectTrayStatus: (index: number) => void
  readonly updateTrayStatus: (model: string, phase: string, fraction: number | null, text: string | null) => void
}

/** The native row from the desktop tray addon; without it the tray keeps its plain label. */
export const loadTrayStatusRow = (addonPath: string, phases: ReadonlyArray<string>): Effect.Effect<Option.Option<TrayStatusRow>> =>
  process.platform !== "darwin" ? Effect.succeed(Option.none()) : Effect.try({
    try: () => {
      const bindings = createRequire(import.meta.url)(addonPath) as TrayStatusBindings
      bindings.configureTrayStatus(phases)
      return Option.some<TrayStatusRow>({
        expect: index => bindings.expectTrayStatus(index),
        present: ({ model, phase, detail }) => {
          switch (detail._tag) {
            case "Working": return bindings.updateTrayStatus(model, phase, null, null)
            case "Progress": return bindings.updateTrayStatus(model, phase, detail.fraction, null)
            case "Memory": return bindings.updateTrayStatus(model, phase, null, detail.text)
          }
        },
        configure: next => bindings.configureTrayStatus(next),
      })
    },
    catch: error => new TrayStatusRowUnavailable({ message: String(error) }),
  }).pipe(Effect.catchTag("TrayStatusRowUnavailable", error =>
    Effect.logWarning(`The tray's live model row is unavailable: ${error.message}`).pipe(Effect.as(Option.none()))))
