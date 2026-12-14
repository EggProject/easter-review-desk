import { useState } from "react"
import { createRoot } from "react-dom/client"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { readServerAddress, saveServerAddress } from "../../lib/config/server-address.ts"
import "./style.css"

function Options({ savedAddress }: { savedAddress: string }) {
  const [address, setAddress] = useState(savedAddress)

  return (
    <form
      className="mx-auto max-w-xl p-6"
      action={async () => {
        await saveServerAddress(chrome.storage.local, address)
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

const root = document.getElementById("root")
if (root) {
  void readServerAddress(chrome.storage.local).then((address) => {
    createRoot(root).render(<Options savedAddress={address ?? ""} />)
  })
}
