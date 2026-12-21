import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

export function ExtensionSettings() {
  const [saved, setSaved] = useState(false)
  return (
    <form
      className="mx-auto max-w-xl p-6"
      onChange={() => setSaved(false)}
      onSubmit={(event) => {
        event.preventDefault()
        setSaved(true)
      }}
    >
      <FieldGroup>
        <Field orientation="horizontal">
          <FieldLabel className="w-40 shrink-0 whitespace-nowrap" htmlFor="desk-server-url">
            A Desk szerver címe
          </FieldLabel>
          <Input id="desk-server-url" type="url" />
        </Field>
        <Field orientation="horizontal">
          <FieldLabel className="w-40 shrink-0 whitespace-nowrap" htmlFor="desk-key">
            API-kulcs
          </FieldLabel>
          <Input id="desk-key" type="password" autoComplete="off" />
        </Field>
        <Button className="self-end" type="submit">
          Mentés
        </Button>
        <output>{saved ? "Beállítások mentve." : null}</output>
      </FieldGroup>
    </form>
  )
}
