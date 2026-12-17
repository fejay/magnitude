import { Schema } from "effect"
import { HuggingFaceArtifactSelectorSchema, HuggingFaceRepositoryIdSchema } from "@magnitudedev/sdk/desktop-host"
import { ModelLoadStageSchema } from "@magnitudedev/sdk"

export const ApplicationPage = Schema.Literal("models", "chat", "connections", "usage", "settings")
export type ApplicationPage = typeof ApplicationPage.Type
/** The pages shown in the main area; the others open Settings over it. */
export type MainPage = Extract<ApplicationPage, "chat" | "models" | "connections">
/** A message raised outside the renderer, shown in the app while its window exists. */
export const HostNotice = Schema.Struct({ title: Schema.String, description: Schema.String })
export type HostNotice = typeof HostNotice.Type
export const HostAction = Schema.Union(
  Schema.TaggedStruct("Navigate", { page: ApplicationPage }),
  Schema.TaggedStruct("StopModel", {}),
  Schema.TaggedStruct("ShowNotice", { notice: HostNotice }),
  Schema.TaggedStruct("QuitFailed", {}),
)
export type HostAction = typeof HostAction.Type
/** What the Add model dialog opens on: a Hugging Face repository (optionally one file in it), or a search. */
export const AddModelRequest = Schema.Union(
  Schema.TaggedStruct("HuggingFace", {
    repository: HuggingFaceRepositoryIdSchema,
    file: Schema.optionalWith(HuggingFaceArtifactSelectorSchema, { as: "Option", exact: true }),
  }),
  Schema.TaggedStruct("Search", { query: Schema.String }),
)
export type AddModelRequest = typeof AddModelRequest.Type
export const QuitFailureDecision = Schema.Literal("KeepOpen", "RetryQuit", "ForceQuit")
export type QuitFailureDecision = typeof QuitFailureDecision.Type
/** What the tray row shows beside an active model's phase. */
export const ModelTrayDetail = Schema.Union(
  /** Work with no measure of its own: a spinner. */
  Schema.TaggedStruct("Working", {}),
  Schema.TaggedStruct("Progress", { fraction: Schema.Number.pipe(Schema.finite(), Schema.between(0, 1)) }),
  /** The memory a loaded model holds. */
  Schema.TaggedStruct("Memory", { text: Schema.String }),
)
/** A model's phase as data, so the native surface words it in its own language. */
export const ModelTrayPhase = Schema.Union(
  Schema.TaggedStruct("Load", { stage: ModelLoadStageSchema }),
  Schema.TaggedStruct("Loaded", {}),
  Schema.TaggedStruct("Stopping", {}),
)
export type ModelTrayPhase = typeof ModelTrayPhase.Type
export const ModelTrayStatus = Schema.TaggedStruct("Active", { model: Schema.String, phase: ModelTrayPhase, detail: ModelTrayDetail })
/**
 * The tray's model line, as state rather than text: the native surface owns its wording, so the
 * language chosen in the app is the language the tray reads in.
 */
export const ModelTrayModelState = Schema.Union(
  ModelTrayStatus,
  /** The first answer about this computer's models has not arrived. */
  Schema.TaggedStruct("Reading", {}),
  Schema.TaggedStruct("Empty", {}),
  /** Neither the service nor the renderer can say what the model is doing. */
  Schema.TaggedStruct("Unavailable", {}),
  /** The window's renderer is gone, so the tray is the surface that says how to get it back. */
  Schema.TaggedStruct("WindowUnavailable", {}),
)
export const ModelTrayPresentation = Schema.Struct({
  state: ModelTrayModelState,
  canStop: Schema.Boolean,
})
