import { useState } from "react"
import { Button } from "@/components/ui/button"

// Chrome offers notifications only on HTTPS or localhost, so elsewhere there is nothing to ask for
const askable = () => window.isSecureContext && typeof Notification !== "undefined" && Notification.permission === "default"

export function EnableNotifications() {
  const [visible, setVisible] = useState(askable)
  if (!visible) return null
  return (
    <Button
      variant="outline"
      onClick={() => {
        void Notification.requestPermission().then(() => {
          setVisible(askable())
        })
      }}
    >
      Értesítések engedélyezése
    </Button>
  )
}
