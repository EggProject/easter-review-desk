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
  const params = new URLSearchParams(location.search)
  const client = params.get("client_id")
  const destination = params.get("redirect_uri")
  const offline = params.get("scope")?.split(" ").includes("offline_access")
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Hozzáférés a Review Deskhez</CardTitle>
          <CardDescription>
            Csak akkor engedélyezd, ha te indítottad a kapcsolódást.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <dl className="grid gap-1">
            <dt>Kliens</dt>
            <dd className="wrap-anywhere">{client}</dd>
            <dt>A válasz címe</dt>
            <dd className="wrap-anywhere">{destination}</dd>
          </dl>
          <p>A kliens olvashatja a közös munkateret, tételeket küldhet és jelöléseket menthet.</p>
          {offline && <p>A hozzáférést később újabb belépés nélkül megújíthatja.</p>}
          {failed && <p role="alert">A kérés érvénytelen vagy lejárt. Indítsd újra a kapcsolódást.</p>}
        </CardContent>
        <CardFooter className="justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={() => { decide(false) }}>Elutasítás</Button>
          <Button disabled={pending || !client || !destination} onClick={() => { decide(true) }}>Engedélyezés</Button>
        </CardFooter>
      </Card>
    </main>
  )
}
