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

export function SignIn({ onSignIn }: { onSignIn: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form
        className="w-full max-w-sm"
        onSubmit={(event) => {
          event.preventDefault()
          onSignIn()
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
                  id="email"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="password">Jelszó</FieldLabel>
                <Input
                  required
                  type="password"
                  autoComplete="current-password"
                  id="password"
                />
              </Field>
            </FieldGroup>
          </CardContent>
          <CardFooter>
            <Button type="submit" className="w-full">
              Belépés
            </Button>
          </CardFooter>
        </Card>
      </form>
    </main>
  )
}
