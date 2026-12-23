import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card"

export function Consent({ decide, pending = false, failed = false }: {
  decide: (accept: boolean) => void
  pending?: boolean
  failed?: boolean
}) {
  const { t } = useTranslation("web")
  const params = new URLSearchParams(location.search)
  const client = params.get("client_id")
  const destination = params.get("redirect_uri")
  const offline = params.get("scope")?.split(" ").includes("offline_access")
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>{t("consent.title")}</CardTitle>
          <CardDescription>
            {t("consent.confirm")}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <dl className="grid gap-1">
            <dt>{t("consent.client")}</dt>
            <dd className="wrap-anywhere">{client}</dd>
            <dt>{t("consent.redirect")}</dt>
            <dd className="wrap-anywhere">{destination}</dd>
          </dl>
          <p>{t("consent.permissions")}</p>
          {offline && <p>{t("consent.offline")}</p>}
          {failed && <p role="alert">{t("consent.failed")}</p>}
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={() => { decide(false) }}>{t("consent.reject")}</Button>
          <Button disabled={pending || !client || !destination} onClick={() => { decide(true) }}>{t("consent.allow")}</Button>
        </CardFooter>
      </Card>
    </main>
  )
}
