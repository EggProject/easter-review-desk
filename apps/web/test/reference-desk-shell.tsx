import type { Language } from "@easter-review-desk/domain-schemas/domain-schemas"
import { createTranslations } from "@easter-review-desk/i18n/react"
import { createRoot } from "react-dom/client"
import { DirectionProvider } from "../src/components/ui/direction"
import {
  AppProviders, deskStateFromSnapshot, type Screen,
} from "@easter-review-desk/review-state/review-state"
import { deskComparison } from "@easter-review-desk/test-fixtures/browser/desk-samples"
import { reviewExampleNow } from "@easter-review-desk/test-fixtures/browser/review-decisions"
import { AppShell } from "../src/App"
import { AppShellProviders } from "../src/components/app-providers"
import { AppReady } from "../src/components/app-ready"
import { ArrivalNotifier } from "../src/components/notifications/arrival-notifier"
import { LeaveDialog } from "../src/components/review/leave-guard"
import { ThemeProvider } from "../src/components/theme-provider"
import { feedback } from "../src/lib/desk-feedback"
import { InboxScreen } from "../src/screens/inbox"
import { SubmissionsScreen } from "../src/screens/submissions"
import { ReferenceDeskAccount } from "./reference-desk-account"
import { ReferenceDeskDecisions } from "./reference-desk-decisions"

type ReferenceDeskPage =
  | "desk-shell-reference"
  | "desk-inbox-reference"
  | "desk-decisions-reference"
  | "desk-submissions-reference"
  | "desk-account-reference"

function screenFor(page: ReferenceDeskPage): Screen {
  if (page === "desk-decisions-reference") return { name: "decisions" }
  if (page === "desk-submissions-reference") return { name: "submissions" }
  return { name: "inbox" }
}

function content(page: ReferenceDeskPage) {
  switch (page) {
    case "desk-account-reference": return <ReferenceDeskAccount />
    case "desk-submissions-reference": return <SubmissionsScreen />
    case "desk-decisions-reference": return <ReferenceDeskDecisions />
    case "desk-inbox-reference": return <InboxScreen />
    case "desk-shell-reference": return <AppShell />
  }
}

function ReferenceDesk({ page }: { page: ReferenceDeskPage }) {
  const initialScreen = () => screenFor(page)
  const initialState = deskStateFromSnapshot(deskComparison, initialScreen(), reviewExampleNow)
  return (
    <ThemeProvider>
      <AppProviders dialog={LeaveDialog} feedback={feedback} initialState={initialState} initialScreen={initialScreen}>
        <AppShellProviders>
          {content(page)}
          <AppReady />
          {page === "desk-shell-reference" && <ArrivalNotifier />}
        </AppShellProviders>
      </AppProviders>
    </ThemeProvider>
  )
}

export async function renderReferenceDesk(language: Language, page: ReferenceDeskPage) {
  const root = document.getElementById("root")
  if (!root) throw new Error("Missing application root")
  // Base UI measures the table on mount. A later font swap changes its
  // content width without resizing the viewport that the scrollbar observes.
  if (page === "desk-decisions-reference") {
    const faces = [...document.fonts].filter(face =>
      face.family === "Roboto" && face.style === "normal" && (face.weight === "400" || face.weight === "500"),
    )
    await Promise.all(faces.map(face => face.load()))
  }
  await createTranslations(language)
  document.documentElement.lang = language
  const application = createRoot(root)
  application.render(
    <DirectionProvider direction="ltr">
      <ReferenceDesk page={page} />
    </DirectionProvider>,
  )
  window.addEventListener("pagehide", () => { application.unmount() }, { once: true })
}
