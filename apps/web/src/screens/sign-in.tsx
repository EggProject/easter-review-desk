import { useState, useTransition } from "react"
import { auth } from "@/lib/auth"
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

export function SignIn() {
  const [message, setMessage] = useState("")
  const [pending, start] = useTransition()
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form
        className="w-full max-w-sm"
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
          const email = data.get("email")
          const password = data.get("password")
          if (typeof email !== "string" || typeof password !== "string") return
          start(async () => {
            try {
              if (location.pathname === "/login") {
                const { error } = await auth.$fetch("/sign-in/email", {
                  method: "POST",
                  onSuccess: webPreferences.clear,
                  body: { email, password, oauth_query: location.search.slice(1) },
                })
                if (error) setMessage("A belépés sikertelen. Ellenőrizd az adatokat, vagy indítsd újra a kapcsolódást.")
                return
              }
              const { error } = await auth.signIn.email({ email, password }, { onSuccess: webPreferences.clear })
              if (!error) window.location.reload()
              else setMessage(error.status === 403 ? "A belépés átmenetileg zárolva van." : "Hibás e-mail-cím vagy jelszó.")
            } catch {
              setMessage("A szerver nem érhető el.")
            }
          })
        }}
      >
        <Card>
          <CardHeader>
            <CardTitle>Belépés a Review Deskbe</CardTitle>
            <CardDescription>
              A fiókodat az adminisztrátor hozza létre.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="email">E-mail-cím</FieldLabel>
                <Input
                  required
                  type="email"
                  autoComplete="username"
                  name="email" id="email"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Jelszó</FieldLabel>
                <Input
                  required
                  type="password"
                  autoComplete="current-password"
                  name="password" id="password"
                />
              </Field>
              {message ? <p role="alert">{message}</p> : null}
            </FieldGroup>
          </CardContent>
          <CardFooter>
            <Button type="submit" disabled={pending} className="w-full">
              Belépés
            </Button>
          </CardFooter>
        </Card>
      </form>
    </main>
  )
}
