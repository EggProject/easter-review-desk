import { join } from "node:path"
import { receivePage } from "../../../../scripts/browser/receive-page.mts"

export async function buildScreens(folder: string) {
  const inbox = await receivePage("web", join(folder, "inbox"))
  const assignment = await receivePage("session-announcement", join(folder, "assignment"))
  return { inbox, assignment }
}
