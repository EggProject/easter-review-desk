import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { auth } from "@easter-review-desk/review-state/lib/auth"
import { webPreferences } from "@/lib/preferences/handlers"
import { useId, useState, useTransition } from "react"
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
  const { t } = useTranslation("web")
  const createdKeyId = useId()
  const keyName = "name" satisfies keyof typeof keys[number]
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
      <DialogTrigger render={<Button variant="outline" />}>{t("navigation.account.open")}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("navigation.account.title")}</DialogTitle>
          <DialogDescription>
            {t("navigation.account.revokeHint")}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const name = new FormData(event.currentTarget).get(keyName)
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
              <FieldLabel htmlFor={keyName}>{t("navigation.account.keyName")}</FieldLabel>
              <Input required id={keyName} name={keyName} />
            </Field>
            <Button disabled={pending} type="submit">
              {t("navigation.account.create")}
            </Button>
            {created ? (
              <Field>
                <FieldLabel htmlFor={createdKeyId}>{t("navigation.account.created")}</FieldLabel>
                <Input id={createdKeyId} readOnly value={created} />
                <FieldDescription>
                  {t("navigation.account.copyHint")}
                </FieldDescription>
              </Field>
            ) : null}
          </FieldGroup>
        </form>
        {error ? (
          <p role="alert">{t("navigation.account.failed")}</p>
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
              {t("navigation.account.revoke")}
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
            {t("navigation.account.signOut")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
