import { expect, it } from "@effect/vitest"
import { basename } from "node:path"
import { vi } from "vitest"
import type { ChromeWindow } from "@easter-review-desk/browser-harness/browser/extension-install/macos/chrome-window"
import type { Action, Check } from "@easter-review-desk/browser-harness/browser/extension-install/macos/cua-driver"
import { InstallError } from "@easter-review-desk/browser-harness/browser/extension-install/cli/install-error"
import { loadUnpacked } from "@easter-review-desk/browser-harness/browser/extension-install/macos/extensions-page"

const extension = { name: "Test Extension", version: "1.2.3", manifest_version: 3 } as const
const folder = "/tmp/local build/chrome-mv3"
const id = "abcdefghijklmnopabcdefghijklmnop"
const main = 1, picker = 2, sheet = 3

// Keep the window controls live. As in run_steps, a failed check prevents
// every subsequent action, including actions in the same call.
function session({ find = false, sheetName = "GoToWindow", initial = "/", pinned = false, icon = true, stuck = false } = {}) {
  const write = vi.fn<(target: number, path: string) => void>()
  const confirm = vi.fn<(target: number) => void>()
  const select = vi.fn()
  const pin = vi.fn()
  const back = vi.fn()
  let focused: number | undefined
  const windows = new Map<number, string>([[main, "Extensions"]])
  const developer = { role: "AXCheckBox", name: "Developer mode", value: "0" }
  const checkbox = { role: "AXCheckBox", name: "Pin to toolbar", value: pinned ? "1" : "0" }
  const field = { role: "AXTextField", value: initial }
  const where = { role: "AXPopUpButton", name: "Where:", value: "Home" }
  const button = (name: string) => ({ role: "AXButton", name })
  let page: Check[] = [developer]

  function control(target: number, check: Check) {
    const controls: Check[] = target === main ? page : target === picker ? [{ role: "AXSheet", name: "open" }, where, button("Select")] :
      [field, find ? { role: "AXWindow", name: "Find" } : { role: "AXSheet", name: sheetName }]
    const match = controls.find((item) =>
      item.role === check.role && (check.name === undefined || item.name === check.name) &&
      (check.value === undefined || item.value === check.value))
    if (!windows.has(target) || !match) throw new InstallError(`Missing control ${JSON.stringify(check)}`)
    return match
  }

  function apply(target: number, { tool, args }: Action) {
    if (tool === "set_value") {
      write(target, args.value ?? "")
      field.value = args.value ?? ""
    } else if (tool === "press_key" && args.key === "/") {
      expect(focused).toBe(picker)
      expect(target).toBe(picker)
      windows.set(sheet, find ? "Find" : "Go to the folder")
    } else if (tool === "press_key" && args.key === "return") {
      confirm(target)
      windows.delete(target)
      where.value = basename(field.value)
    } else if (tool === "click") {
      control(target, args)
      switch (args.name) {
        case "Developer mode":
          developer.value = "1"
          page.push(button("Load unpacked"))
          break
        case "Load unpacked":
          windows.set(picker, "Open")
          break
        case "Select":
          select(where.value)
          windows.delete(target)
          page = [{ role: "AXHeading", name: extension.name }, button("Details")]
          break
        case "Details":
          page = [
            { role: "AXLink", name: "service worker" },
            { role: "AXTextField", name: "Address and search bar", value: `chrome://extensions/?id=${id}` },
            checkbox, button(`${extension.name} details page back button`),
          ]
          if (icon) page.push({ role: "AXPopUpButton", name: extension.name })
          break
        case "Pin to toolbar":
          pin()
          if (!stuck) checkbox.value = checkbox.value === "0" ? "1" : "0"
          break
        case `${extension.name} details page back button`:
          back()
          page = [{ role: "AXHeading", name: "All extensions" }]
          break
        default:
          throw new Error(`Unexpected click on ${String(args.name)}`)
      }
    } else {
      throw new Error(`Unexpected key ${String(args.key)}`)
    }
  }

  const chrome: ChromeWindow = {
    id: main, pid: 7,
    focusPicker(target) {
      focused = target
      return Promise.resolve()
    },
    navigate(url, checks) {
      expect(url).toBe("chrome://extensions")
      for (const check of checks) control(main, check)
      return Promise.resolve()
    },
    windowIds: () => Promise.resolve(new Set(windows.keys())),
    waitForWindow(description, known, title) {
      for (const [id, name] of windows) {
        if (!known.has(id) && (title === undefined || title === name)) return Promise.resolve({ id, title: name })
      }
      throw new InstallError(description)
    },
    waitForWindowGone(description, target) {
      if (windows.has(target)) throw new InstallError(description)
      return Promise.resolve()
    },
    run(steps, target = main) {
      for (const step of steps) {
        if ("tool" in step) apply(target, step)
        for (const check of step.expect ?? []) control(target, check)
      }
      return Promise.resolve()
    },
    find(role, label, target = main) {
      return Promise.resolve({ role, label, value: control(target, { role, name: label }).value })
    },
    openTab: vi.fn(), activateTab: vi.fn(), screenshot: vi.fn(),
  }
  return { chrome, write, confirm, select, pin, back, checkbox }
}

for (const { name, state, missing } of [
  { name: "Chrome Find with a slash", state: { find: true }, missing: /AXSheet.*GoToWindow/ },
  { name: "another sheet with a slash", state: { sheetName: "Search" }, missing: /AXSheet.*GoToWindow/ },
  { name: "the folder sheet without its initial slash", state: { initial: "" }, missing: /AXTextField.*\// },
]) {
  it(`does not enter or confirm a path in ${name}`, async () => {
    const ui = session(state)
    await expect(loadUnpacked(ui.chrome, extension, folder)).rejects.toThrow(missing)
    expect(ui.write).not.toHaveBeenCalled()
    expect(ui.confirm).not.toHaveBeenCalled()
    expect(ui.select).not.toHaveBeenCalled()
  })
}

for (const pinned of [false, true]) {
  it(`loads the selected build and leaves the action pinned when initially pinned = ${String(pinned)}`, async () => {
    const ui = session({ pinned })
    await expect(loadUnpacked(ui.chrome, extension, folder)).resolves.toBe(id)
    expect(ui.write).toHaveBeenCalledExactlyOnceWith(sheet, folder)
    expect(ui.confirm).toHaveBeenCalledExactlyOnceWith(sheet)
    expect(ui.select).toHaveBeenCalledExactlyOnceWith(basename(folder))
    expect(ui.pin).toHaveBeenCalledTimes(pinned ? 0 : 1)
    expect(ui.checkbox.value).toBe("1")
    expect(ui.back).toHaveBeenCalledOnce()
  })

  it(`rejects a missing toolbar icon when initially pinned = ${String(pinned)}`, async () => {
    const ui = session({ pinned, icon: false })
    await expect(loadUnpacked(ui.chrome, extension, folder)).rejects.toThrow(/AXPopUpButton.*Test Extension/)
    expect(ui.back).not.toHaveBeenCalled()
  })
}

it("requires a checked pin even when Chrome already shows the icon", async () => {
  const ui = session({ stuck: true })
  await expect(loadUnpacked(ui.chrome, extension, folder)).rejects.toThrow(/Pin to toolbar/)
  expect(ui.back).not.toHaveBeenCalled()
})
