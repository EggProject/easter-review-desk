import { useTranslation } from "@easter-review-desk/i18n/react"
import { CircleAlert, CircleCheck, Save } from "lucide-react"
import { useActionState, useEffect, useRef, useState } from "react"
import { ReviewDeskLogo } from "@easter-review-desk/web/review-desk-logo"
import { Alert, AlertDescription } from "@easter-review-desk/web/ui/alert"
import { Button } from "@easter-review-desk/web/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@easter-review-desk/web/ui/card"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@easter-review-desk/web/ui/field"
import { Input } from "@easter-review-desk/web/ui/input"
import { Spinner } from "@easter-review-desk/web/ui/spinner"
import { readDeskSettings, saveDeskSettings } from "../../config/key.ts"
import type { ServerAddressStorage } from "@easter-review-desk/extension-sign-in/address-storage"

export function Options({ storage }: { storage: ServerAddressStorage }) {
  const { t } = useTranslation("extension")
  const addressField = useRef<HTMLInputElement>(null)
  const [settings, setSettings] = useState<Awaited<ReturnType<typeof readDeskSettings>>>()
  useEffect(() => {
    let active = true
    void readDeskSettings(storage).then((stored) => {
      if (active) setSettings((edited) => edited ?? stored)
    })
    return () => { active = false }
  }, [storage])

  const { address = "", apiKey = "" } = settings ?? {}
  const [result, save, pending] = useActionState(async () => {
    const outcome = await saveDeskSettings(storage, address, apiKey)
    if (outcome.addressError) addressField.current?.focus()
    return { settings, outcome }
  }, undefined)
  const feedback = !pending && result?.settings === settings ? result?.outcome : undefined
  const storageError = feedback ? feedback.storageError : settings?.storageError

  return (
    <form className="mx-auto max-w-lg p-4 sm:py-12" noValidate action={save}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <h1>{t("options.heading")}</h1>
            <ReviewDeskLogo variant="mark" className="size-5 shrink-0" />
          </CardTitle>
          <CardDescription>
            {t("options.description")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field data-invalid={Boolean(feedback?.addressError)}>
              <FieldLabel className="whitespace-nowrap" htmlFor="desk-server-url">{t("options.address")}</FieldLabel>
              <Input
                ref={addressField}
                id="desk-server-url"
                name="desk-server-url"
                type="url"
                required
                readOnly={pending}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={Boolean(feedback?.addressError)}
                aria-describedby={feedback?.addressError ? "desk-address-error" : undefined}
                placeholder={t("options.example")}
                className="h-10"
                value={address}
                onChange={(event) => { setSettings({ address: event.currentTarget.value, apiKey: "" }) }}
              />
              <FieldError id="desk-address-error">{feedback?.addressError && (
                feedback.addressError === "InvalidDeskAddress" ? t("error.invalidDeskAddress") : t("error.addressRequired")
              )}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="desk-key">{t("options.key")}</FieldLabel>
              <Input
                id="desk-key"
                name="desk-key"
                type="password"
                readOnly={pending}
                autoComplete="off"
                aria-describedby="desk-key-hint"
                className="h-10"
                value={apiKey}
                onChange={(event) => { setSettings({ address, apiKey: event.currentTarget.value }) }}
              />
              <FieldDescription id="desk-key-hint">
                {t("options.keyHint")}
              </FieldDescription>
            </Field>
            {storageError && (
              <Alert variant="destructive">
                <CircleAlert aria-hidden="true" strokeWidth={1.75} />
                <AlertDescription>
                  {storageError === "UnreadableSettings" ? t("error.unreadableSettings") : t("error.saveFailed")}
                </AlertDescription>
              </Alert>
            )}
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-between gap-3">
          <output className="flex items-center gap-2 text-sm font-medium text-success-fg">
            {feedback?.saved && (
              <>
                <CircleCheck aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
                {t("options.saved")}
              </>
            )}
          </output>
          <Button size="lg" type="submit" disabled={pending}>
            {pending
              ? <Spinner aria-hidden="true" data-icon="inline-start" />
              : <Save aria-hidden="true" strokeWidth={1.75} data-icon="inline-start" />}
            {pending ? t("options.saving") : t("options.save")}
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}
