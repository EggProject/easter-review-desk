import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import type { AppSidebarImages } from "@easter-review-desk/ui-app-sidebar/app-sidebar"
import { Effect, Fiber, Layer } from "effect"
import { shellExample } from "./desk-shell.ts"
import { inboxExample } from "./desk-inbox.ts"
import { decisionsExample } from "./desk-decisions.ts"
import { submissionsExample } from "./desk-submissions.ts"
import { accountExample } from "./desk-account.ts"

const pages = {
  "desk-shell": shellExample,
  "desk-inbox": inboxExample,
  "desk-decisions": decisionsExample,
  "desk-submissions": submissionsExample,
  "desk-account": accountExample,
}

export async function mountDeskExample(language: Language, page: keyof typeof pages, images: AppSidebarImages) {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing application root")
  document.documentElement.lang = language
  document.documentElement.dataset.deskExample = page
  const application = await pages[page](language, root, images)
  const running = Effect.runFork(Layer.launch(application))
  window.addEventListener("pagehide", () => { Effect.runFork(Fiber.interrupt(running)) }, { once: true })
}
