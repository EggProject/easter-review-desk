import type { Check, CuaDriver, ElementInfo, Step, WindowInfo } from "./cua-driver.ts"
import { InstallError } from "../cli/install-error.ts"
import { windowEvents } from "./window-events.ts"
import { waitUntil } from "../chrome/wait.ts"

const addressBar = { role: "AXTextField", name: "Address and search bar" } as const

// Every call is bound to the pid of the Chrome this check launched and to one of its own windows.
export interface ChromeWindow {
  readonly pid: number
  readonly id: number
  focusPicker(windowId: number): Promise<void>
  run(steps: ReadonlyArray<Step>, windowId?: number): Promise<void>
  find(role: string, label: string, windowId?: number): Promise<ElementInfo>
  windowIds(): Promise<ReadonlySet<number>>
  waitForWindow(description: string, known: ReadonlySet<number>, title?: string): Promise<WindowInfo>
  waitForWindowGone(description: string, id: number): Promise<void>
  navigate(url: string, expect: ReadonlyArray<Check>): Promise<void>
  openTab(url: string, expect: ReadonlyArray<Check>): Promise<void>
  activateTab(title: string): Promise<void>
  screenshot(file: string): Promise<{ width: number; height: number }>
}

export async function openChromeWindow(driver: CuaDriver, pid: number): Promise<ChromeWindow> {
  const changes = windowEvents(pid)
  const main = await waitUntil(async () => {
    const windows = await driver.windows(pid)
    return windows.length === 0 ? undefined : windows
  }, changes)
  const [first] = main
  if (main.length !== 1 || first === undefined) {
    throw new InstallError(`the launched Chrome (pid ${String(pid)}) shows ${String(main.length)} windows, so the target window is ambiguous`)
  }
  const id = first.id

  async function find(role: string, label: string, windowId = id) {
    const matches = (await driver.elements(pid, windowId, label)).filter((element) => element.role === role && element.label === label)
    const [match] = matches
    if (matches.length !== 1 || match === undefined) {
      throw new InstallError(`expected one ${role} "${label}" in window ${String(windowId)} and found ${String(matches.length)}`)
    }
    return match
  }

  async function navigate(url: string, expect: ReadonlyArray<Check>) {
    await driver.run(pid, id, [
      { tool: "set_value", args: { ...addressBar, value: url } },
      { tool: "press_key", args: { ...addressBar, key: "return" }, expect },
    ])
  }

  return {
    pid,
    id,
    find,
    focusPicker: (windowId) => driver.focusPicker(pid, windowId),
    navigate,
    run: (steps, windowId = id) => driver.run(pid, windowId, steps),
    windowIds: async () => new Set((await driver.windows(pid)).map((window) => window.id)),
    waitForWindow: (description, known, title) =>
      waitUntil(async () => {
        const fresh = (await driver.windows(pid)).filter((window) => !known.has(window.id) && (title === undefined || window.title === title))
        if (fresh.length > 1) throw new InstallError(`${description}: ${String(fresh.length)} new windows opened, so the target is ambiguous`)
        return fresh[0]
      }, changes),
    waitForWindowGone: async (_description, windowId) => {
      await waitUntil(async () => ((await driver.windows(pid)).some((window) => window.id === windowId) ? undefined : true), changes)
    },
    openTab: async (url, expect) => {
      await driver.run(pid, id, [{ tool: "click", args: { role: "AXButton", name: "New Tab" } }])
      await navigate(url, expect)
    },
    activateTab: (title) =>
      driver.run(pid, id, [
        {
          tool: "click",
          args: { role: "AXRadioButton", name: title },
          expect: [{ role: "AXRadioButton", name: title, value: "1" }],
        },
      ]),
    screenshot: (file) => driver.screenshot(pid, id, file),
  }
}
