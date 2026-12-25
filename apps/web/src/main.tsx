import { Authorize } from "@/screens/authorize"
import { SessionError } from "@/screens/session-error"
import { SignIn } from "@/screens/sign-in"
import { readPreferences } from "@/lib/preferences"
import { watchPreferenceChanges, webPreferences } from "@/lib/preferences/handlers"
import { languagePreference } from "@/lib/preferences/language"
import { prepareSession } from "@/lib/session"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import { AppReady } from "@/components/app-ready"
import { ThemeProvider } from "@/components/theme-provider.tsx"

const root = document.getElementById("root")
if (!root) throw new Error("Missing application root")

const signInPage = location.pathname === "/login" || location.pathname === "/consent"
// The Desk downloads while the session is prepared. The sign-in pages never ask for it.
// A failed download is answered below by the error screen and its retry.
const desk = signInPage ? undefined : import("./App.tsx").catch(() => undefined)

async function preparePage(): Promise<Awaited<ReturnType<typeof prepareSession>> | "consent"> {
  if (signInPage) {
    webPreferences.apply(undefined)
    return location.pathname === "/login" ? "signed-out" : "consent"
  }
  const changes = watchPreferenceChanges()
  try {
    const [status, preferences] = await Promise.all([prepareSession(), readPreferences()])
    webPreferences.apply(changes.current(preferences))
    return status
  } finally {
    changes.dispose()
  }
}

const status = await preparePage()
await languagePreference.initialize()
const App = status === "ready" ? (await desk)?.default : undefined

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      {status === "consent" ? <Authorize /> : status === "signed-out" ? <SignIn /> : App ? <App /> : <SessionError />}
      {!App && <AppReady />}
    </ThemeProvider>
  </StrictMode>
)
