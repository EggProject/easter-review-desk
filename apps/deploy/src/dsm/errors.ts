import { Schema } from "effect"

export class DsmUnreachable extends Schema.TaggedError<DsmUnreachable>()("DsmUnreachable", {
  step: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `${this.step}: a DSM nem érhető el vagy a tanúsítványa nem ellenőrizhető`
  }
}

export class DsmUnexpected extends Schema.TaggedError<DsmUnexpected>()("DsmUnexpected", {
  step: Schema.String,
  cause: Schema.Defect(),
}) {
  override get message() {
    return `${this.step}: a DSM váratlan választ adott`
  }
}

export class DsmRefused extends Schema.TaggedError<DsmRefused>()("DsmRefused", {
  step: Schema.String,
  code: Schema.optional(Schema.Number),
}) {
  override get message() {
    return `${this.step}: a DSM hibát adott (DSM-hibakód: ${this.code === undefined ? "nincs" : String(this.code)})`
  }
}

const loginReasons = {
  credentials: "hibás felhasználónév vagy jelszó",
  "otp-missing": "a DSM kétlépcsős kódot kér, de nem kapott",
  "otp-invalid": "hibás vagy lejárt kétlépcsős kód; futtasd újra egy friss kóddal",
  blocked: "a DSM a sok hibás próbálkozás miatt letiltotta ezt a címet",
  "no-user": "nincs megadva felhasználónév",
  "no-password": "nincs megadva jelszó",
}

export class LoginRefused extends Schema.TaggedError<LoginRefused>()("LoginRefused", {
  reason: Schema.Literals(["credentials", "otp-missing", "otp-invalid", "blocked", "no-user", "no-password"]),
  code: Schema.optional(Schema.Number),
}) {
  override get message() {
    const text = `bejelentkezés: ${loginReasons[this.reason]}`
    return this.code === undefined ? text : `${text} (DSM-hibakód: ${String(this.code)})`
  }
}

export class InsecureTlsRefused extends Schema.TaggedError<InsecureTlsRefused>()("InsecureTlsRefused", {}) {
  override get message() {
    return "a DSM_CERT_NAME üres: tanúsítvány-ellenőrzés nélkül nem küldöm el a DSM-jelszót. Add meg a DSM tanúsítványának nevét, vagy ha vállalod a kockázatot, használd az --insecure-tls kapcsolót"
  }
}
