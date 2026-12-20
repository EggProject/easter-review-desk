import type { ChromeWindow } from "../macos/chrome-window.ts"
import type { Fixtures, Report, Role } from "./fixtures.ts"
import { InstallError } from "../cli/install-error.ts"

// The titles of the probe pages that the fixture origins serve, which name their tabs in the tab strip.
const probeTitles = {
  app: "Review Desk app fixture",
  content: "Isolated HTML content",
  unrelated: "Unrelated page",
} as const satisfies Record<Role, string>

export const captureButton = { role: "AXButton", name: "Request capture" } as const

function judge(role: Role, origin: string, report: Report): string {
  const image = report.image
  if (role === "app") {
    if (report.reply !== "captured" || image === null || image.width <= 0 || image.height <= 0) {
      throw new InstallError(`the ${role} origin ${origin} should answer with a PNG but answered ${JSON.stringify(report)}`)
    }
    return `captured, PNG ${String(image.width)}x${String(image.height)}, ${String(image.bytes)} bytes`
  }
  if (report.reply !== "refused" || image !== null) {
    throw new InstallError(`the ${role} origin ${origin} should be refused without an image but answered ${JSON.stringify(report)}`)
  }
  return "refused, no image"
}

// Activates the tab of one origin, asks its page for a capture and judges the answer.
export async function checkCapture(chrome: ChromeWindow, fixtures: Fixtures, role: Role): Promise<string> {
  await chrome.activateTab(probeTitles[role])
  const [reported] = await Promise.all([
    fixtures.nextReport(role),
    chrome.run([{ tool: "click", args: captureButton }]),
  ])
  const outcome = judge(role, fixtures.origins[role], reported)
  return `${role} origin ${fixtures.origins[role]}: ${outcome}`
}
