import { keySlot, readKey } from "../../config/key.ts"
import { config } from "../../config/settings.ts"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { readServerAddress, type ServerAddressStorage } from "../../config/server-address.ts"

// Chrome sizes the embedded options dialog from the first layout, so the form renders before the stored address arrives.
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
      className="mx-auto max-w-xl p-6"
      action={async () => {
        const slot = keySlot(address)
        await storage.set({ [config.addressKey]: address, ...(slot && { [slot]: key.trim() }) })
        setSaved(true)
      }}
    >
      <FieldGroup>
        <Field orientation="horizontal">
          <FieldLabel className="w-40 shrink-0 whitespace-nowrap" htmlFor="desk-server-url">
            A Desk szerver címe
          </FieldLabel>
          <Input
            id="desk-server-url"
            type="url"
            value={address}
            onChange={(event) => {
              edited.current = true
              setAddress(event.currentTarget.value)
              setKey("")
              setSaved(false) }}
          />
        </Field>
        <Field orientation="horizontal">
          <FieldLabel className="w-40 shrink-0 whitespace-nowrap" htmlFor="desk-key">API-kulcs</FieldLabel>
          <Input id="desk-key" type="password" autoComplete="off" value={key}
            onChange={(event) => {
              edited.current = true
              setKey(event.currentTarget.value)
              setSaved(false)
            }} />
        </Field>
        <Button className="self-end" type="submit">Mentés</Button>
        <output>{saved ? "Beállítások mentve." : null}</output>
      </FieldGroup>
    </form>
  )
}
