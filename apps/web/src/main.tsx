import { Authorize } from "@/screens/authorize"
import { SessionError } from "@/screens/session-error"
import { SignIn } from "@/screens/sign-in"
import { readPreferences } from "@easter-review-desk/theme-preferences/lib/preferences"
import { watchPreferenceChanges } from "@easter-review-desk/theme-preferences/lib/preferences/handlers"
import { languagePreference } from "@easter-review-desk/theme-preferences/lib/preferences/language"
import { prepareSession } from "@easter-review-desk/review-state/lib/session"
import { StrictMode, type ComponentType } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import { AppReady } from "@/components/app-ready"
import { ThemeProvider, webPreferences } from "@/components/theme-provider.tsx"

const root = document.getElementById("root")
if (!root) throw new Error("Missing application root")

const signInPage = location.pathname === "/login" || location.pathname === "/consent"
// The Desk downloads while the session is prepared. The sign-in pages never ask for it.
// A failed download is answered below by the error screen and its retry.
const desk = signInPage ? undefined : import("./App.tsx").catch(() => undefined)

interface PreparedPage {
  status: Awaited<ReturnType<typeof prepareSession>> | "consent"
  App?: ComponentType | undefined
}

async function preparePage(): Promise<PreparedPage> {
  if (signInPage) {
    webPreferences.apply(undefined)
    return { status: location.pathname === "/login" ? "signed-out" : "consent" }
  }
  const changes = watchPreferenceChanges()
  try {
    const [status, preferences] = await Promise.all([prepareSession(), readPreferences()])
    // The first render waits for the Desk too, so a choice made in another tab until then still counts.
    const App = status === "ready" ? (await desk)?.default : undefined
    webPreferences.apply(changes.current(preferences))
    return { status, App }
  } finally {
    changes.dispose()
  }
}

const { status, App } = await preparePage()
await languagePreference.initialize()

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      {status === "consent" ? <Authorize /> : status === "signed-out" ? <SignIn /> : App ? <App /> : <SessionError />}
      {!App && <AppReady />}
    </ThemeProvider>
  </StrictMode>
)
