import { isIP } from "node:net"
import { posix } from "node:path"
import { Schema } from "effect"
import type { Settings } from "../settings.ts"
import { validCron } from "./cron.ts"

// Every key of the NAS settings with the check of its value, in the order the installer asks them.
// The example file documents the same keys.
const rule = (test: (value: string) => boolean, message: string) =>
  Schema.String.check(Schema.makeFilter((value: string) => test(value) || message))

const pattern = (regExp: RegExp, message: string) => rule((value) => regExp.test(value), message)
const dnsName = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/
const port = rule((value) => /^[1-9]\d*$/.test(value) && Number(value) <= 65535, "1 és 65535 közötti egész szám kell")
const nasPath = rule((value) => /^\/volume\d+(?:\/[\w.-]+)+$/.test(value) && posix.normalize(value) === value && !value.split("/").includes(".."),
  "abszolút NAS-út kell, például /volume1/docker/review-desk")
const id = rule((value) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 2147483647, "1 és 2147483647 közötti egész szám kell (a 0 a root)")
const image = pattern(/^(?=.*[:@])(?!.*:latest$)[a-z0-9]+(?:[._\/-][a-z0-9]+)*(?::[\w][\w.-]{0,127})?(?:@sha256:[a-f0-9]{64})?$/, "rögzített verziójú image kell, például név:verzió")
const repository = pattern(/^[a-z0-9]+(?:[._\/-][a-z0-9]+)*$/, "image-név kell címke nélkül, kisbetűkkel")
const label = pattern(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, "egyetlen kisbetűs gépnév kell (betű, szám, kötőjel)")
const timeZone = rule((value) => {
  try { return new Intl.DateTimeFormat(undefined, { timeZone: value }).resolvedOptions().timeZone !== "" }
  catch { return false }
}, "IANA időzóna kell, például Europe/Budapest")

export const choices = {
  ACCESS: ["tailscale", "public"],
  PLATFORM: ["linux/amd64", "linux/arm64"],
} satisfies Record<string, string[]>

export const nasFields = {
  NAS_HOST: rule((value) => isIP(value) !== 0 || dnsName.test(value), "a NAS IP-címe vagy DNS-neve kell"),
  DSM_PORT: port,
  DSM_CERT_NAME: rule((value) => value === "" || dnsName.test(value), "üres vagy a DSM tanúsítványának DNS-neve kell"),
  NAS_DIR: nasPath,
  PROJECT_NAME: pattern(/^[a-z0-9][a-z0-9_-]*$/, "kisbetűs projektnév kell (betű, szám, kötőjel, aláhúzás)"),
  ACCESS: rule((value) => choices.ACCESS.includes(value), "tailscale vagy public kell"),
  DATA_DIR: nasPath,
  BACKUP_DIR: nasPath,
  APP_USER: pattern(/^[a-z0-9_][a-z0-9._-]{0,63}$/, "kisbetűs DSM-felhasználónév kell (betű, szám, pont, kötőjel, aláhúzás)"),
  PUID: id,
  PGID: id,
  PLATFORM: rule((value) => choices.PLATFORM.includes(value), "linux/amd64 vagy linux/arm64 kell"),
  DESK_PORT: port,
  HTML_PORT: port,
  TS_DESK_HOSTNAME: label,
  TS_HTML_HOSTNAME: label,
  TS_TAG: pattern(/^tag:[a-z0-9][a-z0-9-]*$/, "Tailscale tag kell, például tag:review-desk"),
  TAILNET: pattern(/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.ts\.net$/, "a tailnet DNS-neve kell, például example.ts.net"),
  DB: pattern(/^postgres$/, "a NAS-on csak PostgreSQL használható (DB=postgres), automatikus adatmigráció nincs"),
  POSTGRES_IMAGE: image,
  BACKUP_CRON: rule(validCron, "hatmezős cron kifejezés kell (másodperc perc óra nap hónap hét napja)"),
  RESTIC_FORGET_ARGS: pattern(/^--[a-z][\w-]*(?: [\w.:-]+)*$/, "restic forget kapcsolók kellenek, például --keep-daily 7 --prune"),
  TZ: timeZone,
  APP_IMAGE: repository,
  BACKUP_IMAGE: repository,
  BUN_IMAGE: image,
  RESTIC_BASE_IMAGE: image,
  TAILSCALE_IMAGE: image,
}

export const bunImage = (config: Settings) => image.check(Schema.makeFilter(value => {
  const expected = config.defaults.BUN_IMAGE ?? ""
  const digest = expected.split("@")[1]
  return (digest !== undefined && value.endsWith("@" + digest))
    || `ehhez a kiadáshoz ezt a Bun-képet használd: ${expected}. Frissítéskor a NAS-on tárolt nas.env fájlban módosítsd a BUN_IMAGE sort`
}))

export type NasKey = keyof typeof nasFields
export const isNasKey = (key: string): key is NasKey => Object.hasOwn(nasFields, key)
export const nasKeys: readonly NasKey[] = Object.keys(nasFields).filter(isNasKey)

// The keys that reach the NAS. They are asked before the sign-in and are not stored on the NAS.
export const accessKeys: readonly NasKey[] = ["NAS_HOST", "DSM_PORT", "DSM_CERT_NAME", "NAS_DIR"]
