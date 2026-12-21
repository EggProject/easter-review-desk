import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"

export function Account({ onSignOut }: { onSignOut: () => void }) {
  const [keys, setKeys] = useState<string[]>([])
  const [created, setCreated] = useState("")
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) setCreated("")
      }}
    >
      <DialogTrigger render={<Button variant="outline" />}>Fiók</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>A bővítmény kulcsai</DialogTitle>
          <DialogDescription>
            A visszavont kulccsal többé nem küldhetsz be oldalt.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const name = new FormData(event.currentTarget).get("name")
            if (typeof name !== "string" || !name.trim()) return
            setKeys((previous) => [...previous, name.trim()])
            setCreated(name.trim())
            event.currentTarget.reset()
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="name">Kulcs neve</FieldLabel>
              <Input required id="name" name="name" />
            </Field>
            <Button type="submit">Kulcs létrehozása</Button>
            {created ? (
              <Field>
                <FieldLabel htmlFor="created">Új API-kulcs</FieldLabel>
                <Input id="created" readOnly value={`minta-${created}`} />
                <FieldDescription>
                  Másold a bővítmény beállításaiba. Csak most láthatod.
                </FieldDescription>
              </Field>
            ) : null}
          </FieldGroup>
        </form>
        {keys.map((name, index) => (
          <div key={index} className="flex items-center justify-between gap-2">
            <span className="truncate">{name}</span>
            <Button
              variant="outline"
              onClick={() => {
                setKeys((previous) => previous.filter((_, i) => i !== index))
                setCreated("")
              }}
            >
              Visszavonás
            </Button>
          </div>
        ))}
        <DialogFooter>
          <Button variant="secondary" onClick={onSignOut}>
            Kijelentkezés
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
