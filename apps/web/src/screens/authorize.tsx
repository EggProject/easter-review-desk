import { useState, useTransition } from "react"
import { auth } from "@easter-review-desk/review-state/lib/auth"
import { Consent } from "./consent"

export function Authorize() {
  const [failed, setFailed] = useState(false)
  const [pending, start] = useTransition()
  function decide(accept: boolean) {
    start(async () => {
      try {
        const { error } = await auth.$fetch("/oauth2/consent", {
          method: "POST",
          body: { accept, oauth_query: location.search.slice(1) },
        })
        if (error) setFailed(true)
      } catch {
        setFailed(true)
      }
    })
  }
  return <Consent decide={decide} pending={pending} failed={failed} />
}
