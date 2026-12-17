/**
 * The tray, the app menus and this suite are about behaviour, not about which language a fresh
 * install opens in. Render components with fixed English copy so assertions can name it.
 */
import { initializeLanguage } from "../src/i18n/language-store"

initializeLanguage("en")
