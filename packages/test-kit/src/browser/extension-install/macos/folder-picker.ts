import { basename } from "node:path"
import type { ChromeWindow } from "./chrome-window.ts"

// The picker is a window of the launched Chrome. Its "Go to the folder" sheet takes a typed path,
// which is the only way to name a folder that no list row shows.
export async function chooseFolder(chrome: ChromeWindow, folder: string, known: ReadonlySet<number>): Promise<void> {
  const picker = await chrome.waitForWindow("the folder picker to open", known, "Open")
  const withPicker = await chrome.windowIds()
  // The panel only takes the key once its buttons exist.
  await chrome.run([
    { expect: [{ role: "AXButton", name: "Select" }] },
    { tool: "press_key", args: { key: "/", delivery_mode: "foreground" } },
  ], picker.id)
  const goTo = await chrome.waitForWindow("the Go to the folder sheet to open", withPicker)
  await chrome.run([
    { expect: [{ role: "AXTextField" }] },
    { tool: "set_value", args: { role: "AXTextField", value: folder } },
    { tool: "press_key", args: { role: "AXTextField", key: "return", delivery_mode: "foreground" } },
  ], goTo.id)
  await chrome.waitForWindowGone("the Go to the folder sheet to close", goTo.id)
  await chrome.run([
    { expect: [{ role: "AXPopUpButton", name: "Where:", value: basename(folder) }] },
    { tool: "click", args: { role: "AXButton", name: "Select" } },
  ], picker.id)
  await chrome.waitForWindowGone("the folder picker to close", picker.id)
}
