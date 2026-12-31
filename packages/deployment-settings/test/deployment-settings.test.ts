import { expect, it } from "@effect/vitest"
import { exitCode } from "@easter-review-desk/deployment-settings/cli"
import { CommandFailed, decodeSettings, isNasKey, nasKeys, parseEnvFile, sharePath } from "@easter-review-desk/deployment-settings/deployment-settings"

it("distinguishes a missing Docker command from a failed build in the CLI exit code", () => {
  expect(exitCode(new CommandFailed({ command: "docker" }))).toBe(2)
  expect(exitCode(new CommandFailed({ command: "docker", code: undefined }))).toBe(2)
  expect(exitCode(new CommandFailed({ command: "docker buildx", code: 7 }))).toBe(1)
})

it("preserves quoted values and reports repeated and malformed NAS settings in file order", () => {
  const { values, problems } = parseEnvFile('# NAS\r\nTZ="Europe/Budapest"\r\nAPP_USER="a # b"\r\nTZ=UTC\r\nbad\r\nNAS_HOST=host name')
  expect([...values]).toEqual([["TZ", "Europe/Budapest"], ["APP_USER", "a # b"]])
  expect(problems.map(problem => problem.key)).toEqual(["TZ", "5. sor", "NAS_HOST"])
})

it("accepts only the installer's own NAS keys", () => {
  expect(nasKeys).toContain("PLATFORM")
  for (const key of nasKeys) expect(isNasKey(key)).toBe(true)
  for (const key of ["", "platform", "toString", "__proto__", "BETTER_AUTH_SECRET"]) expect(isNasKey(key)).toBe(false)
})

it("rejects incomplete application settings before any source is used", () => {
  for (const invalid of [null, undefined, "settings", {}, { version: 1 }]) expect(() => decodeSettings(invalid)).toThrow()
})

it("gives both DSM APIs a share-relative path while preserving embedded volume names", () => {
  expect(sharePath("/volume12/docker/volume2/project")).toBe("/docker/volume2/project")
  expect(sharePath("/docker/volume2/project")).toBe("/docker/volume2/project")
})
