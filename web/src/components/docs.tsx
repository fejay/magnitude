import { useState } from "react"
import { ChatCircleIcon, CubeIcon, GraphicsCardIcon, HardDrivesIcon, LightningIcon, PlugIcon, WarningCircleIcon } from "@phosphor-icons/react"
import { AppModal, ModalBody } from "./app-modal"
import { useTranslation } from "@/i18n/language-store"
import { cn } from "@/lib/utils"

/**
 * The usage guide that Docs opens, served with the app itself rather than from a website: its chapters listed beside
 * the chosen one on wide windows, and as a scrolling row above it on narrow ones.
 */
export function DocsDialog({ onClose }: { onClose: () => void }) {
  const t = useTranslation()
  const guide = t.docsPage
  const chapters = [
    { key: "quickStart", icon: LightningIcon, content: guide.quickStart },
    { key: "models", icon: CubeIcon, content: guide.models },
    { key: "offline", icon: HardDrivesIcon, content: guide.offline },
    { key: "chat", icon: ChatCircleIcon, content: guide.chat },
    { key: "api", icon: PlugIcon, content: guide.api },
    { key: "hardware", icon: GraphicsCardIcon, content: guide.hardware },
    { key: "troubleshooting", icon: WarningCircleIcon, content: guide.troubleshooting },
  ] as const
  const [current, setCurrent] = useState<string>(chapters[0].key)
  const chapter = chapters.find(entry => entry.key === current) ?? chapters[0]
  return <AppModal title={guide.title} onClose={onClose}>
    <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
      <nav aria-label={guide.chapters} className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-4 py-2 sm:w-48 sm:flex-col sm:gap-0.5 sm:overflow-y-auto sm:border-b-0 sm:border-r sm:py-3 dark:border-slate-750">
        {chapters.map(({ key, icon: ChapterIcon, content }) => (
          <button key={key} type="button" aria-current={current === key ? "page" : undefined} onClick={() => setCurrent(key)}
            className={cn("relative flex shrink-0 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium transition-colors duration-150",
              current === key
                ? "bg-blue-50 text-blue-700 before:absolute before:left-0 before:top-1/2 before:h-4 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-blue-600 before:content-[''] dark:bg-slate-800 dark:text-blue-400 dark:before:bg-blue-400"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100")}>
            <ChapterIcon className="size-4 shrink-0" />{content.title}
          </button>
        ))}
      </nav>
      <ModalBody>
        <h2 className="font-heading text-base font-semibold">{chapter.content.title}</h2>
        <p className="mt-1 text-[13px] text-slate-600 dark:text-slate-400">{chapter.content.intro}</p>
        <ol className="mt-4 list-decimal space-y-2 pl-5 text-[13px] leading-relaxed marker:font-medium marker:text-slate-400 dark:marker:text-slate-500">
          {chapter.content.steps.map((step, index) => <li key={index} className="pl-0.5">{step}</li>)}
        </ol>
        {chapter.content.tip !== "" && <p className="mt-4 rounded-lg border border-slate-200 border-l-2 border-l-blue-500 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-750 dark:border-l-blue-400 dark:bg-slate-900/40 dark:text-slate-400">
          {chapter.content.tip}
        </p>}
      </ModalBody>
    </div>
  </AppModal>
}
