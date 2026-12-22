import { auth } from "@/lib/auth"
import { webPreferences } from "@/lib/preferences/handlers"
import { useState, useTransition } from "react"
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

export function Account({
  onSignOut,
}: {
  onSignOut: (action: () => void) => void
}) {
  const [keys, setKeys] = useState<
    { id: string; name: string | null | undefined }[]
  >([])
  const [created, setCreated] = useState("")
  const [error, setError] = useState(false)
  const [pending, start] = useTransition()
  function run(action: () => Promise<void>) {
    setError(false)
    start(async () => {
      try {
        await action()
      } catch {
        setError(true)
      }
    })
  }
  return (
    <Dialog
      onOpenChange={(open) => {
        setCreated("")
        setKeys([])
        if (open)
          run(async () => {
            const result = await auth.apiKey.list()
            if (result.error) {
              setError(true)
              return
            }
            setKeys(result.data.apiKeys.map(({ id, name }) => ({ id, name })))
          })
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
            const form = event.currentTarget
            run(async () => {
              const result = await auth.apiKey.create({ name: name.trim() })
              if (result.error) {
                setError(true)
                return
              }
              const { id, key } = result.data
              setKeys((previous) => [...previous, { id, name: name.trim() }])
              setCreated(key)
              form.reset()
            })
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="name">Kulcs neve</FieldLabel>
              <Input required id="name" name="name" />
            </Field>
            <Button disabled={pending} type="submit">
              Kulcs létrehozása
            </Button>
            {created ? (
              <Field>
                <FieldLabel htmlFor="created">Új API-kulcs</FieldLabel>
                <Input id="created" readOnly value={created} />
                <FieldDescription>
                  Másold a bővítmény beállításaiba. Csak most láthatod.
                </FieldDescription>
              </Field>
            ) : null}
          </FieldGroup>
        </form>
        {error ? (
          <p role="alert">A művelet nem sikerült. Próbáld újra.</p>
        ) : null}
        {keys.map(({ name, id }) => (
          <div key={id} className="flex items-center justify-between gap-2">
            <span className="truncate">{name}</span>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                run(async () => {
                  const result = await auth.apiKey.delete({ keyId: id })
                  if (result.error) {
                    setError(true)
                    return
                  }
                  setKeys((previous) => previous.filter((key) => key.id !== id))
                  setCreated("")
                })
              }}
            >
              Visszavonás
            </Button>
          </div>
        ))}
        <DialogFooter>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => {
              onSignOut(() => {
                run(async () => {
                  const result = await auth.signOut()
                  if (result.error) {
                    setError(true)
                    return
                  }
                  webPreferences.clear()
                  window.location.reload()
                })
              })
            }}
          >
            Kijelentkezés
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
