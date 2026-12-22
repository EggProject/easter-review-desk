import { RefreshCwIcon } from "lucide-react"
import { ErrorState } from "@/components/error-state"
import { Button } from "@/components/ui/button"

export function SessionError() {
  return (
    <main className="grid min-h-dvh place-items-center">
      <ErrorState
        title="A munkamenet nem indítható el."
        description="Ellenőrizd a kapcsolatot, majd próbáld újra. Ha a hiba továbbra is fennáll, jelezd a Desk üzemeltetőjének."
      >
        <Button type="button" onClick={() => { window.location.reload() }}>
          <RefreshCwIcon data-icon="inline-start" /> Újrapróbálás
        </Button>
      </ErrorState>
    </main>
  )
}
