import { Effect, Option, Schema } from "effect"
import { AppearancePreference, DEFAULT_LANGUAGE_PREFERENCE, LanguagePreference } from "@magnitudedev/sdk/desktop-host"
import { ApplicationHostFailed, type ApplicationHost } from "@magnitudedev/client-common"
import { renderApplication } from "../run"

const APPEARANCE_KEY = "magnitude:appearance"
const LANGUAGE_KEY = "magnitude:language"

/** A browser keeps the viewer's preferences; everything about the server comes from ACN. */
const host: ApplicationHost = {
  window: Option.none(),
  appearance: {
    read: Effect.try({ try: () => window.localStorage.getItem(APPEARANCE_KEY), catch: () => new ApplicationHostFailed({ message: "The saved appearance could not be read." }) }).pipe(
      Effect.map(value => Schema.is(AppearancePreference)(value) ? value : "system" as const),
    ),
    save: preference => Effect.try({ try: () => window.localStorage.setItem(APPEARANCE_KEY, preference), catch: () => new ApplicationHostFailed({ message: "The appearance could not be saved in this browser." }) }),
  },
  language: {
    read: Effect.try({ try: () => window.localStorage.getItem(LANGUAGE_KEY), catch: () => new ApplicationHostFailed({ message: "The saved language could not be read." }) }).pipe(
      Effect.map(value => Schema.is(LanguagePreference)(value) ? value : DEFAULT_LANGUAGE_PREFERENCE),
    ),
    save: preference => Effect.try({ try: () => window.localStorage.setItem(LANGUAGE_KEY, preference), catch: () => new ApplicationHostFailed({ message: "The language could not be saved in this browser." }) }),
  },
  shell: Option.none(),
}

renderApplication({ host, origin: Effect.succeed(window.location.origin), navigation: "location", canSignIn: true, reconnect: "OnConnect" })
