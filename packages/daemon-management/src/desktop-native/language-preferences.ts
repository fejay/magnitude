import { FileSystem } from "@effect/platform"
import { GlobalStorage, makeGlobalStorage, makeConfigStorage, MagnitudeConfigSchema, readStructuredFile } from "@magnitudedev/storage"
import { DEFAULT_LANGUAGE_PREFERENCE, type LanguagePreference } from "@magnitudedev/sdk/desktop-host"
import { Context, Effect, Option, Schema } from "effect"

export class LanguagePreferencesFailed extends Schema.TaggedError<LanguagePreferencesFailed>()("LanguagePreferencesFailed", {
  message: Schema.String,
}) {}

export interface LanguagePreferences {
  readonly read: Effect.Effect<LanguagePreference, LanguagePreferencesFailed>
  readonly write: (preference: LanguagePreference) => Effect.Effect<void, LanguagePreferencesFailed>
}
export const LanguagePreferences = Context.GenericTag<LanguagePreferences>("desktop/LanguagePreferences")

export const makeLanguagePreferences = (clientDataDirectory: string) => Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem
  const storage = makeGlobalStorage({ root: clientDataDirectory })
  const config = yield* makeConfigStorage().pipe(Effect.provideService(GlobalStorage, storage))
  return LanguagePreferences.of({
    read: readStructuredFile(storage.paths.configFile, MagnitudeConfigSchema.pick("language")).pipe(
      Effect.provideService(FileSystem.FileSystem, fs),
      Effect.flatMap(result => result._tag === "Invalid" ? Effect.fail(result.error)
        : Effect.succeed(result._tag === "Missing" ? DEFAULT_LANGUAGE_PREFERENCE : Option.getOrElse(result.value.language, () => DEFAULT_LANGUAGE_PREFERENCE))),
      Effect.mapError(() => new LanguagePreferencesFailed({ message: "The saved language could not be read. Using the default language." })),
    ),
    write: preference => config.update(current => ({ ...current, language: Option.some(preference) })).pipe(
      Effect.asVoid,
      Effect.mapError(() => new LanguagePreferencesFailed({ message: "The language could not be saved. Check access to the ModelDock configuration and try again." })),
    ),
  })
})
