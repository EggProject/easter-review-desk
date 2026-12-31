import { Effect, Schema } from "effect"
import { Deployment, Prompt, say } from "@easter-review-desk/deployment-settings/deployment-settings"
import { apis } from "./apis.ts"
import { Dsm } from "./client.ts"
import { dsmCodes, type Envelope } from "./envelope.ts"
import { DsmRefused, DsmUnexpected, LoginRefused } from "./errors.ts"

const decodeSession = Schema.decodeUnknownEffect(Schema.Struct({ sid: Schema.String, synotoken: Schema.optional(Schema.String) }))
const otpRequired = (code: number | undefined) => code !== undefined && dsmCodes.otpRequired.some((value) => value === code)

const attempt = (session: string, account: string, password: string, otp: string) => Dsm.use((dsm) => dsm.request("bejelentkezés", apis.auth, "login", {
  account,
  passwd: password,
  session,
  format: "sid",
  enable_syno_token: "yes",
  ...(otp !== "" && { otp_code: otp }),
}))

const refusal = (answer: Envelope) => {
  const code = answer.error?.code
  if (code === dsmCodes.badCredentials) return new LoginRefused({ reason: "credentials", code })
  if (code === dsmCodes.badOtp) return new LoginRefused({ reason: "otp-invalid", code })
  if (code === dsmCodes.blocked) return new LoginRefused({ reason: "blocked", code })
  if (otpRequired(code)) return new LoginRefused({ reason: "otp-missing", ...(code !== undefined && { code }) })
  return new DsmRefused({ step: "bejelentkezés", ...(code !== undefined && { code }) })
}

// Asks for the account, the password and the two-step code on every run; none of them is saved.
export const login = Effect.fn("login")(function* (where: string, previous?: string) {
  const { config } = yield* Deployment
  const prompt = yield* Prompt
  const account = previous ?? (yield* prompt.line("DSM-felhasználó (rendszergazda): ")).trim()
  if (account === "") return yield* new LoginRefused({ reason: "no-user" })
  const password = yield* prompt.secret("DSM-jelszó: ")
  if (password === "") return yield* new LoginRefused({ reason: "no-password" })
  // Without a code the DSM may wait for a sign-in approval that this command cannot see, so it asks first.
  let otp = (yield* prompt.line("Kétlépcsős kód (6 jegy; ha a fiókon nincs kétlépcsős azonosítás, hagyd üresen): ")).trim()
  yield* say(`Bejelentkezés: ${account} @ ${where}`)
  let answer = yield* attempt(config.dsm.session, account, password, otp)
  if (!answer.success && otpRequired(answer.error?.code) && otp === "") {
    otp = (yield* prompt.line(`A DSM kétlépcsős kódot kér (DSM-hibakód: ${String(answer.error?.code)}). Add meg a 6 jegyű kódot: `)).trim()
    answer = yield* attempt(config.dsm.session, account, password, otp)
  }
  if (!answer.success) return yield* refusal(answer)
  const session = yield* decodeSession(answer.data).pipe(Effect.mapError((cause) => new DsmUnexpected({ step: "bejelentkezés", cause })))
  yield* Dsm.use((dsm) => dsm.begin({ sid: session.sid, token: session.synotoken ?? "" }))
  return account
})

export const logout = Deployment.use(({ config }) => Dsm.use((dsm) =>
  dsm.request("kijelentkezés", apis.auth, "logout", { session: config.dsm.session }).pipe(
    Effect.ignore,
    Effect.andThen(dsm.end),
  )))

export const sessionExpired = (error: Error) =>
  error instanceof DsmRefused && error.code !== undefined && dsmCodes.expiredSession.includes(error.code)
