import { useEffect, useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { readServerAddress, saveServerAddress, type ServerAddressStorage } from "../../lib/config/server-address.ts"

// Chrome sizes the embedded options dialog from the first layout, so the form renders before the stored address arrives.
export function Options({ storage }: { storage: ServerAddressStorage }) {
  const [address, setAddress] = useState("")

  useEffect(() => {
    void readServerAddress(storage).then((saved) => {
      setAddress((typed) => typed === "" ? saved ?? "" : typed)
    })
  }, [storage])

  return (
    <form
      className="mx-auto max-w-xl p-6"
      action={async () => {
        await saveServerAddress(storage, address)
      }}
    >
      <FieldGroup>
        <Field orientation="horizontal">
          <FieldLabel className="shrink-0" htmlFor="desk-server-url">
            A Desk szerver címe
          </FieldLabel>
          <Input
            id="desk-server-url"
            type="url"
            value={address}
            onChange={(event) => { setAddress(event.currentTarget.value) }}
          />
        </Field>
        <Button className="self-end" type="submit">Mentés</Button>
      </FieldGroup>
    </form>
  )
}
