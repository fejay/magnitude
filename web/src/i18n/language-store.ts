import { useSyncExternalStore } from "react"
import { DEFAULT_LANGUAGE, TRANSLATIONS, type Language, type Translation } from "./translations"

/**
 * UI language store. Persistence belongs to the application host — the desktop app keeps the
 * preference in its configuration beside appearance, a browser keeps it in localStorage — so this
 * holds only the value the current window renders with, initialized from that host at startup.
 */
const listeners = new Set<() => void>()
let preference: Language = DEFAULT_LANGUAGE

const applyLanguage = (): void => {
  // Guarded for non-browser renderers (SSR, tests) where a stub document has no documentElement.
  if (typeof document === "undefined" || !document.documentElement) return
  document.documentElement.lang = preference
}

const publish = (): void => {
  applyLanguage()
  listeners.forEach((listener) => listener())
}

export const initializeLanguage = (initial: Language = DEFAULT_LANGUAGE): void => {
  preference = initial
  publish()
}

export const setLanguagePreference = (next: Language): void => {
  if (preference === next) return
  preference = next
  publish()
}

export const getLanguagePreference = (): Language => preference

export const subscribeLanguage = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useLanguagePreference = (): Language =>
  useSyncExternalStore(subscribeLanguage, getLanguagePreference, () => preference)

/** Translated strings for the active language; falls back to English for unknown keys. */
export const useTranslation = (): Translation =>
  TRANSLATIONS[useLanguagePreference()]

/** Imperative translate for non-React code paths. */
export const t = (): Translation => TRANSLATIONS[preference]

// Apply the default to <html lang> as soon as this module loads, before the host answers.
applyLanguage()
