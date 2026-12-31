import type { ChromeWindow } from "../macos/chrome-window.ts"

// The panel lists the address of the tab it was opened on and enables its drawing button for that tab,
// which only the extension's own side panel page does.
export async function openSidePanel(chrome: ChromeWindow, extensionName: string, tabAddress: string): Promise<void> {
  await chrome.run([
    {
      tool: "click",
      args: { role: "AXPopUpButton", name: extensionName },
      expect: [
        { role: "AXButton", name: "Close side panel" },
        { role: "AXCheckBox", name: "Jelölés rajzolása", enabled: true },
        { text: tabAddress },
        { text: "Feladat" },
        { text: "Esc" },
      ],
    },
  ])
}
