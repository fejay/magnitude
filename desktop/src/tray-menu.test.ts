import { describe, expect, it, vi } from "vitest"
import { buildTrayMenu, MODEL_STATUS_ITEM, trayModelLine } from "./tray-menu"

const actions = () => ({ open: vi.fn(), stopModel: vi.fn(), quit: vi.fn() })
const model = {
  state: {
    _tag: "Active" as const,
    model: "Bonsai",
    phase: { _tag: "Loaded" as const },
    detail: { _tag: "Memory" as const, text: "18.4 GB" },
  },
  canStop: true,
}
const labels = (menu: ReturnType<typeof buildTrayMenu>) =>
  menu.flatMap(item => "label" in item && typeof item.label === "string" ? [item.label] : [])
describe("native tray menu", () => {
  it.each(["Starting", "Failed", "CleanupFailed", "Stopping", "Stopped"] as const)("keeps Open, Settings, and Quit available during %s without stale model actions", service => {
    const menu = buildTrayMenu({ service, model, language: "en" }, actions())
    const text = labels(menu)
    expect(text).toContain("Model status unavailable")
    expect(text).toContain("Open ModelDock")
    expect(text).toContain("Settings")
    expect(text).toContain("Quit ModelDock")
    expect(text).not.toContain("Stop Model")
    expect(text).not.toContain(model.state.model)
    expect(menu.some(item => "id" in item && item.id === MODEL_STATUS_ITEM)).toBe(false)
  })
  it("marks the model line for the live row only while a model is active", () => {
    const active = buildTrayMenu({ service: "Ready", model, language: "en" }, actions())
    expect(active.findIndex(item => "id" in item && item.id === MODEL_STATUS_ITEM)).toBe(1)
    const idle = buildTrayMenu({ service: "Ready", model: { state: { _tag: "Empty" }, canStop: false }, language: "en" }, actions())
    expect(idle.some(item => "id" in item && item.id === MODEL_STATUS_ITEM)).toBe(false)
  })
  it("routes every actionable item to the common application actions", () => {
    const callbacks = actions()
    const menu = buildTrayMenu({ service: "Ready", model, language: "en" }, callbacks)
    for (const item of menu) if ("click" in item) item.click?.()
    expect(callbacks.open.mock.calls).toEqual([[], ["models"], ["settings"]])
    expect(callbacks.stopModel).toHaveBeenCalledOnce()
    expect(callbacks.quit).toHaveBeenCalledOnce()
  })
})
describe("tray wording", () => {
  it("words the whole menu in the language chosen in the app", () => {
    const chinese = labels(buildTrayMenu({ service: "Ready", model, language: "zh-Hans" }, actions()))
    expect(chinese).toEqual(expect.arrayContaining(["服务运行中", "模型", "设置", "停止模型", "退出 ModelDock"]))
    expect(chinese).toContain("Bonsai · 已加载 · 18.4 GB")
  })
  it("words each model state, including the ones the renderer cannot report", () => {
    expect(trayModelLine({ _tag: "Reading" }, "zh-Hans")).toBe("正在读取模型状态…")
    expect(trayModelLine({ _tag: "Empty" }, "zh-Hans")).toBe("未加载模型")
    expect(trayModelLine({ _tag: "Unavailable" }, "en")).toBe("Model status unavailable")
    expect(trayModelLine({ _tag: "WindowUnavailable" }, "zh-Hans")).toBe("窗口不可用 · 打开 ModelDock 重试")
  })
  it("shows progress beside a measured load stage", () => {
    expect(trayModelLine({
      _tag: "Active", model: "Bonsai", phase: { _tag: "Load", stage: "optimizing" }, detail: { _tag: "Progress", fraction: 0.34 },
    }, "zh-Hans")).toBe("Bonsai · 优化中 · 34%")
  })
})
