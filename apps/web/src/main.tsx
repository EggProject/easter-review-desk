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
import App from "./App.tsx"
import { AppReady } from "@/components/app-ready"
import { ThemeProvider } from "@/components/theme-provider.tsx"

const root = document.getElementById("root")
if (!root) throw new Error("Missing application root")

async function preparePage(): Promise<Awaited<ReturnType<typeof prepareSession>> | "consent"> {
  if (location.pathname === "/login" || location.pathname === "/consent") {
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

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      {status === "consent" ? <Authorize /> : status === "signed-out" ? <SignIn /> : status === "ready" ? <App /> : <SessionError />}
      {status !== "ready" && <AppReady />}
    </ThemeProvider>
  </StrictMode>
)
