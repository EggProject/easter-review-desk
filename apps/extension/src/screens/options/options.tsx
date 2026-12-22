import { keySlot, readKey } from "../../config/key.ts"
import { config } from "../../config/settings.ts"
import { CircleCheck, Save } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { Button } from "@easter-review-desk/web/ui/button"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@easter-review-desk/web/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@easter-review-desk/web/ui/field"
import { Input } from "@easter-review-desk/web/ui/input"
import { readServerAddress, type ServerAddressStorage } from "../../config/server-address.ts"

export function Options({ storage }: { storage: ServerAddressStorage }) {
  const edited = useRef(false)
  const [address, setAddress] = useState("")

  const [key, setKey] = useState("")
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    let active = true
    void readServerAddress(storage).then(async (value) => {
      if (!value) return
      const stored = await readKey(storage, value)
      if (active && !edited.current) {
        setAddress(value)
        setKey(stored)
      }
    })
    return () => { active = false }
  }, [storage])

  return (
    <form
      className="mx-auto max-w-lg p-4 sm:py-12"
      action={async () => {
        const slot = keySlot(address)
        await storage.set({ [config.addressKey]: address, ...(slot && { [slot]: key.trim() }) })
        setSaved(true)
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle><h1>Kapcsolat a Review Deskkel</h1></CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="desk-server-url">A Desk szerver címe</FieldLabel>
              <Input
                id="desk-server-url"
                type="url"
                placeholder="https://desk.example.com"
                className="h-10"
                value={address}
                onChange={(event) => {
                  edited.current = true
                  setAddress(event.currentTarget.value)
                  setKey("")
                  setSaved(false)
                }}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="desk-key">API-kulcs</FieldLabel>
              <Input
                id="desk-key"
                type="password"
                autoComplete="off"
                aria-describedby="desk-key-hint"
                className="h-10"
                value={key}
                onChange={(event) => {
                  edited.current = true
                  setKey(event.currentTarget.value)
                  setSaved(false)
                }}
              />
              <FieldDescription id="desk-key-hint">
                A bővítmény csak a megadott szerverhez használja ezt a kulcsot.
              </FieldDescription>
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-between gap-3">
          <output className="flex items-center gap-2 text-sm font-medium text-success-fg">
            {saved && (
              <>
                <CircleCheck aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
                Beállítások mentve.
              </>
            )}
          </output>
          <Button size="lg" type="submit">
            <Save aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />
            Mentés
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}
