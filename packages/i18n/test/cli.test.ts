import { expect, it } from "@effect/vitest"
import { existsSync } from "node:fs"
import configuration from "../i18next.config.ts"
import { checkTranslations } from "./cli.ts"

const packageFolder = new URL("../", import.meta.url)

function expectSuccess(...args: string[]) {
  const { status, output } = checkTranslations(packageFolder, args)
  expect(status, output).toBe(0)
}

it("i18next-cli lint checks both applications without a baseline", () => {
  expect(configuration.lint?.baseline).toBeUndefined()
  expect(existsSync(new URL("i18next-lint-baseline.json", packageFolder))).toBe(false)
  expectSuccess("lint")
})

it("i18next-cli status treats identical translations as errors", () => {
  expect(configuration.status?.checkIdentical).toBe("error")
  expectSuccess("status")
})

it("i18next-cli status --unused finds no unused keys", () => {
  expectSuccess("status", "--unused")
})

it("i18next-cli extract --ci --dry-run finds no catalogue changes", () => {
  expectSuccess("extract", "--ci", "--dry-run")
})

it("i18next-cli types --ci finds up-to-date declarations", () => {
  expectSuccess("types", "--ci")
})
