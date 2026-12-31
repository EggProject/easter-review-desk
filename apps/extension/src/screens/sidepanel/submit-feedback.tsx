import { openOptions } from "@easter-review-desk/chrome-integration/storage"
import type { TFunction } from "@easter-review-desk/translations/translations"
import { useTranslation } from "@easter-review-desk/i18n/react"
import { Alert, AlertDescription, AlertTitle } from "@easter-review-desk/web/ui/alert"
import { Button } from "@easter-review-desk/web/ui/button"
import { Spinner } from "@easter-review-desk/web/ui/spinner"
import { CircleAlert, CircleCheck, Send, Settings } from "lucide-react"
import { useState } from "react"
import type { DeskFailure } from "@easter-review-desk/extension-sign-in/desk-failure"
import { deskFailureText } from "@easter-review-desk/extension-sign-in/desk-failure"
import type { PanelSnapshot } from "@easter-review-desk/tab-drafts/tab-drafts"

const submitSlot: keyof PanelSnapshot["actions"] = "submit"

function OpenSettings() {
  const { t } = useTranslation("extension")
  const [failed, setFailed] = useState(false)
  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        variant="outline"
        size="sm"
        onClick={() => { void openOptions().catch(() => { setFailed(true) }) }}
      >
        <Settings aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
        {t("submit.settings")}
      </Button>
      {failed && <AlertDescription>{t("submit.settingsFailed")}</AlertDescription>}
    </div>
  )
}

function disabledReason(t: TFunction<"extension">, draft: PanelSnapshot | undefined, choicesError: DeskFailure | undefined) {
  if (draft?.sending) return t("submit.pending")
  if (draft?.pendingMark !== undefined) return t("submit.capturing")
  if (!draft?.marks.length) return t("submit.addMark")
  if (choicesError?._tag === "MissingDeskAddress") return t("submit.addServer")
  return undefined
}

export function SubmitFeedback({ choicesError, draft }: {
  choicesError: DeskFailure | undefined
  draft: PanelSnapshot | undefined
}) {
  const { t, i18n } = useTranslation("extension")
  const status = draft?.status
  const reason = disabledReason(t, draft, choicesError)
  return (
    <footer className="flex shrink-0 flex-col gap-2 px-4 pb-4">
      {(choicesError !== undefined || status) && (
        <div className="flex max-h-[35dvh] flex-col gap-2 overflow-y-auto wrap-anywhere">
          {choicesError !== undefined && (
            <Alert variant="danger" data-choices-status="error" className="p-3">
              <CircleAlert aria-hidden="true" strokeWidth={1.75} />
              <AlertDescription>{deskFailureText(i18n.t, choicesError)}</AlertDescription>
              {choicesError._tag === "MissingDeskAddress" && <OpenSettings />}
            </Alert>
          )}
          {status?.kind === "error" && (
            <Alert variant="destructive" data-submit-status="error">
              <CircleAlert aria-hidden="true" strokeWidth={1.75} />
              <AlertDescription>{deskFailureText(i18n.t, status.failure)}</AlertDescription>
            </Alert>
          )}
          {status?.kind === "success" && (
            <Alert role="status" data-submit-status="success">
              <CircleCheck aria-hidden="true" strokeWidth={1.75} />
              <AlertTitle>{t("submit.sent")}</AlertTitle>
              <AlertDescription>
                <a href={status.submissionsUrl} target="_blank" rel="noopener noreferrer">{t("submit.open")}</a>
              </AlertDescription>
            </Alert>
          )}
        </div>
      )}
      <Button
        data-slot={submitSlot}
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
        {draft?.sending ? t("submit.sending") : t("submit.send")}
      </Button>
      {reason && <p id="submit-reason" className="text-center text-sm text-muted-foreground">{reason}</p>}
    </footer>
  )
}
