import { Alert, AlertDescription, AlertTitle } from "@easter-review-desk/web/ui/alert"
import { Button } from "@easter-review-desk/web/ui/button"
import { Spinner } from "@easter-review-desk/web/ui/spinner"
import { CircleAlert, CircleCheck, Send, Settings } from "lucide-react"
import { useState } from "react"
import { missingDeskAddress } from "../../live/submit/desk-url.ts"
import type { PanelSnapshot } from "./tab-draft.ts"

function OpenSettings() {
  const [failed, setFailed] = useState(false)
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="outline"
        size="sm"
        onClick={() => { void chrome.runtime.openOptionsPage().catch(() => { setFailed(true) }) }}
      >
        <Settings aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
        Beállítások megnyitása
      </Button>
      {failed && <AlertDescription>Nem sikerült megnyitni a beállításokat.</AlertDescription>}
    </div>
  )
}

function disabledReason(draft: PanelSnapshot | undefined, choicesError: string | undefined) {
  if (draft?.sending) return "A beküldés folyamatban van."
  if (draft?.pendingMark !== undefined) return "A jelölés képe készül…"
  if (!draft?.marks.length) return "A beküldéshez adj hozzá legalább egy jelölést."
  if (choicesError === missingDeskAddress) return "A beküldéshez add meg a Desk szerver címét."
  return undefined
}

export function SubmitFeedback({ choicesError, draft }: {
  choicesError: string | undefined
  draft: PanelSnapshot | undefined
}) {
  const status = draft?.status
  const reason = disabledReason(draft, choicesError)
  return (
    <footer className="flex shrink-0 flex-col gap-2 px-4 pb-4">
      {(choicesError !== undefined || status) && (
        <div className="flex max-h-[35dvh] flex-col gap-2 overflow-y-auto wrap-anywhere">
          {choicesError !== undefined && (
            <Alert variant="danger" data-choices-status="error" className="p-3">
              <CircleAlert aria-hidden="true" strokeWidth={1.75} />
              <AlertDescription>{choicesError}</AlertDescription>
              {choicesError === missingDeskAddress && <OpenSettings />}
            </Alert>
          )}
          {status?.kind === "error" && (
            <Alert variant="destructive" data-submit-status="error">
              <CircleAlert aria-hidden="true" strokeWidth={1.75} />
              <AlertDescription>{status.message}</AlertDescription>
            </Alert>
          )}
          {status?.kind === "success" && (
            <Alert role="status" data-submit-status="success">
              <CircleCheck aria-hidden="true" strokeWidth={1.75} />
              <AlertTitle>Beküldve</AlertTitle>
              <AlertDescription>
                <a href={status.submissionsUrl} target="_blank" rel="noopener noreferrer">Megnyitás a Deskben</a>
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}
      <Button
        data-slot="submit"
        className="w-full"
        variant={draft?.marks.length ? "default" : "secondary"}
        size="lg"
        type="button"
        disabled={reason !== undefined}
        aria-describedby={reason ? "submit-reason" : undefined}
        onClick={() => { void draft?.actions.submit() }}
      >
        {draft?.sending
          ? <Spinner data-icon="inline-start" aria-hidden="true" className="motion-reduce:animate-none" />
          : <Send aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />}
        {draft?.sending ? "Beküldés…" : "Beküldés"}
      </Button>
      {reason && <p id="submit-reason" className="text-center text-sm text-muted-foreground">{reason}</p>}
    </footer>
  )
}
