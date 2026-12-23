import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { RefreshCwIcon } from "lucide-react"
import { ErrorState } from "@/components/error-state"
import { Button } from "@/components/ui/button"

export function SessionError() {
  const { t } = useTranslation("web")
  return (
    <main className="grid min-h-dvh place-items-center">
      <ErrorState
        title={t("session.title")}
        description={t("session.description")}
      >
        <Button type="button" onClick={() => { window.location.reload() }}>
          <RefreshCwIcon data-icon="inline-start" /> {t("session.retry")}
        </Button>
      </ErrorState>
    </main>
  )
}
