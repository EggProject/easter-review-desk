import type { ChromeWindow } from "../macos/chrome-window.ts"
import { InstallError } from "../cli/install-error.ts"

const deskUrlField = { role: "AXTextField", name: "A Desk szerver címe" } as const

// Saves the address in the extension options, leaves the page and opens it again to read the stored value back.
export async function saveDeskUrl(chrome: ChromeWindow, extensionId: string, deskUrl: string): Promise<string> {
  const options = `chrome-extension://${extensionId}/options.html`
  await chrome.openTab(options, [deskUrlField])
  await chrome.run([
    { tool: "set_value", args: { ...deskUrlField, value: deskUrl } },
    { tool: "click", args: { role: "AXButton", name: "Mentés" }, expect: [{ text: "Elmentve" }] },
  ])
  await chrome.navigate("about:blank", [{ ...deskUrlField, gone: true }])
  await chrome.navigate(options, [deskUrlField])
  const stored = (await chrome.find(deskUrlField.role, deskUrlField.name)).value
  if (stored !== deskUrl) throw new InstallError(`the options page shows "${String(stored)}" after reopening, but "${deskUrl}" was saved`)
  return deskUrl
}
