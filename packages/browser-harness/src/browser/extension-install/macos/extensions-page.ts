import type { BuiltExtension } from "../chrome/build-folder.ts"
import type { ChromeWindow } from "./chrome-window.ts"
import { chooseFolder } from "./folder-picker.ts"
import { InstallError } from "../cli/install-error.ts"

const developerMode = { role: "AXCheckBox", name: "Developer mode" } as const
const detailsAddress = /^chrome:\/\/extensions\/\?id=([a-p]{32})$/

// The same steps as the manual install: Developer mode, then "Load unpacked" with the build folder.
// Leaves chrome://extensions on the card list with the action pinned to the toolbar, and returns the extension id.
export async function loadUnpacked(chrome: ChromeWindow, extension: BuiltExtension, folder: string): Promise<string> {
  await chrome.navigate("chrome://extensions", [developerMode])
  const switchBefore = await chrome.find(developerMode.role, developerMode.name)
  if (switchBefore.value !== "0") {
    throw new InstallError(`Developer mode is already on in the new profile (value ${String(switchBefore.value)}), so the starting state is not clean`)
  }
  await chrome.run([
    {
      tool: "click",
      args: developerMode,
      expect: [{ ...developerMode, value: "1" }, { role: "AXButton", name: "Load unpacked" }],
    },
  ])

  const known = await chrome.windowIds()
  await chrome.run([{ tool: "click", args: { role: "AXButton", name: "Load unpacked" } }])
  await chooseFolder(chrome, folder, known)

  // A service worker link on the card is what Chrome shows for a Manifest V3 extension.
  await chrome.run([
    { expect: [{ role: "AXHeading", name: extension.name }] },
    { tool: "click", args: { role: "AXButton", name: "Details" }, expect: [{ role: "AXLink", name: "service worker" }] },
  ])
  const address = (await chrome.find("AXTextField", "Address and search bar")).value ?? ""
  const id = detailsAddress.exec(address)?.[1]
  if (id === undefined) throw new InstallError(`the details page of the loaded extension has an unexpected address: ${address}`)

  const pin = { role: "AXCheckBox", name: "Pin to toolbar" } as const
  const current = await chrome.find(pin.role, pin.name)
  if (current.value === "0") await chrome.run([{ tool: "click", args: pin }])
  await chrome.run([
    { expect: [{ ...pin, value: "1" }, { role: "AXPopUpButton", name: extension.name }] },
    {
      tool: "click",
      args: { role: "AXButton", name: `${extension.name} details page back button` },
      expect: [{ role: "AXHeading", name: "All extensions" }],
    },
  ])
  return id
}
