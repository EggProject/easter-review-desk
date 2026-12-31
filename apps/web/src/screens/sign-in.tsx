import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { useState, useTransition } from "react"
import { auth } from "@easter-review-desk/review-state/lib/auth"
import { webPreferences } from "@/lib/preferences/handlers"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card"
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

type Credentials = Pick<Parameters<typeof auth.signIn.email>[0], "email" | "password">
const emailField = "email" satisfies keyof Credentials
const passwordField = "password" satisfies keyof Credentials

export function SignIn() {
  const { t } = useTranslation("web")
  const [failure, setFailure] = useState<"connection" | "locked" | "invalid" | "offline">()
  const messages = {
    connection: t("signIn.connection"),
    locked: t("signIn.locked"),
    invalid: t("signIn.invalid"),
    offline: t("signIn.offline"),
  }
  const [pending, start] = useTransition()
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form
        className="w-full max-w-sm"
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          const email = data.get(emailField)
          const password = data.get(passwordField)
          if (typeof email !== "string" || typeof password !== "string") return
          start(async () => {
            try {
              if (location.pathname === "/login") {
                const { error } = await auth.$fetch("/sign-in/email", {
                  method: "POST",
                  onSuccess: webPreferences.clear,
                  body: { email, password, oauth_query: location.search.slice(1) },
                })
                if (error) setFailure("connection")
                return
              }
              const { error } = await auth.signIn.email({ email, password }, { onSuccess: webPreferences.clear })
              if (!error) window.location.reload()
              else setFailure(error.status === 403 ? "locked" : "invalid")
            } catch {
              setFailure("offline")
            }
          })
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>{t("signIn.title")}</CardTitle>
            <CardDescription>
              {t("signIn.description")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor={emailField}>{t("signIn.email")}</FieldLabel>
                <Input
                  required
                  type="email"
                  autoComplete="username"
                  name={emailField} id={emailField}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={passwordField}>{t("signIn.password")}</FieldLabel>
                <Input
                  required
                  type="password"
                  autoComplete="current-password"
                  name={passwordField} id={passwordField}
                />
              </Field>
              {failure ? <p role="alert">{messages[failure]}</p> : null}
            </FieldGroup>
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={pending} className="w-full">
              {t("signIn.submit")}
            </Button>
          </CardFooter>
        </Card>
      </form>
    </main>
  )
}
