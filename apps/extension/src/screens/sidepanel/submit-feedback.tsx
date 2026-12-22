import { CircleAlert, CircleCheck } from "lucide-react"
import { Alert, AlertDescription } from "@easter-review-desk/web/ui/alert"

export type SubmitStatus =
  | { readonly kind: "success" }
  | { readonly kind: "error"; readonly message: string }

export function SubmitFeedback({ choicesError, status }: {
  choicesError: string | undefined
  status: SubmitStatus | undefined
}) {
  return (
    <>
      {choicesError !== undefined && (
        <Alert variant="danger" data-choices-status="error" className="p-3">
          <CircleAlert aria-hidden="true" strokeWidth={1.75} />
          <AlertDescription>{choicesError}</AlertDescription>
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
          <AlertDescription>Beküldve</AlertDescription>
        </Alert>
      )}
    </>
  )
}
