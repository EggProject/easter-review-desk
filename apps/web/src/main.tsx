import { Authorize } from "@/screens/authorize"
import { SessionError } from "@/screens/session-error"
import { SignIn } from "@/screens/sign-in"
import { prepareSession } from "@/lib/session"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { AppReady } from "@/components/app-ready"
import { ThemeProvider } from "@/components/theme-provider.tsx"

const root = document.getElementById("root")
if (!root) throw new Error("Missing application root")

const status = location.pathname === "/login" ? "signed-out" : location.pathname === "/consent" ? "consent" : await prepareSession()
createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      {status === "consent" ? <Authorize /> : status === "signed-out" ? <SignIn /> : status === "ready" ? <App /> : <SessionError />}
      {status !== "ready" && <AppReady />}
    </ThemeProvider>
  </StrictMode>
)
