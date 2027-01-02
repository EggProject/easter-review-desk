import { Account } from "../src/components/account"
import { Authorize } from "../src/screens/authorize"
import { SessionError } from "../src/screens/session-error"
import { SignIn } from "../src/screens/sign-in"

export function ReferenceDeskAccount() {
  const view = new URLSearchParams(location.search).get("view")
  if (view === "consent") return <Authorize />
  if (view === "error") return <SessionError />
  if (view === "account") return <Account onSignOut={action => { action() }} />
  return <SignIn />
}
