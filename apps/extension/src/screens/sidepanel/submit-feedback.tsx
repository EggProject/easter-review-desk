import { Alert, AlertDescription } from "@/components/ui/alert"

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
        <Alert variant="destructive" data-choices-status="error">
          <AlertDescription>{choicesError}</AlertDescription>
        </Alert>
      )}
      {status?.kind === "error" && (
        <Alert variant="destructive" data-submit-status="error">
          <AlertDescription>{status.message}</AlertDescription>
        </Alert>
      )}
      {status?.kind === "success" && (
        <Alert role="status" data-submit-status="success">
          <AlertDescription>Beküldve</AlertDescription>
        </Alert>
      )}
    </>
  )
}
