import { expect, it } from "@effect/vitest"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { catalogue, compareCatalogues } from "@easter-review-desk/catalogue-checks/catalogue-checks"
import { checkTranslations } from "./cli.ts"

const original = { brand: "Review Desk", save: "Mentés", greeting: "Szia, {{name}}!" }
const translated = { brand: "Review Desk", save: "Save", greeting: "Hi, {{name}}!" }

function sample() {
  const root = mkdtempSync(join(tmpdir(), "review-desk-catalogues-"))
  function read(locale: string) {
    const raw: unknown = JSON.parse(readFileSync(join(root, locale, "common.json"), "utf8"))
    return catalogue("common", raw)
  }
  function write(locale: string, value: unknown) {
    mkdirSync(join(root, locale), { recursive: true })
    writeFileSync(join(root, locale, "common.json"), JSON.stringify(value, null, 2) + "\n")
  }
  return {
    root, write,
    check() {
      compareCatalogues(read("hu"), read("en"), new Set(["common:brand"]))
    },
  }
}

it.each([
  ["en", { ...translated, save: undefined }, "Missing translation for common:save"],
  ["en", { ...translated, save: "" }, "Empty or invalid value at common:save"],
  ["hu", { ...original, save: "" }, "Empty or invalid value at common:save"],
  ["en", { ...translated, save: "   " }, "Empty or invalid value at common:save"],
  ["en", { ...translated, brand: undefined }, "Missing translation for common:brand"],
  ["hu", { ...original, brand: undefined }, "Unexpected translation for common:brand"],
  ["en", { ...translated, save: original.save }, "Identical translation for common:save"],
  ["en", { ...translated, greeting: "Hi, {{user}}!" }, "Different placeholders for common:greeting"],
  ["en", { ...translated, save: false }, "Empty or invalid value at common:save"],
] as const)("rejects an invalid %s catalogue %#", (locale, value, reason) => {
  const project = sample()
  try {
    project.write("hu", original)
    project.write("en", translated)
    project.check()
    project.write(locale, value)
    expect(() => { project.check() }).toThrow(reason)
  } finally {
    rmSync(project.root, { recursive: true })
  }
})

it.each([
  { args: ["status", "--unused"], code: "", message: "2 unused key(s)" },
  { args: ["extract", "--ci", "--dry-run"], code: 't("common:save"); t("common:absent")', message: "+ absent:" },
])("detects key drift with $args", ({ args, code, message }) => {
  const project = sample()
  try {
    const source = join(project.root, "sample.ts")
    const config = {
      locales: ["hu", "en"],
      extract: { input: ["sample.ts"], output: "{{language}}/{{namespace}}.json", defaultNS: "common" },
    }
    writeFileSync(join(project.root, "i18next.config.mjs"), "export default " + JSON.stringify(config))
    project.write("hu", { save: original.save })
    project.write("en", { save: translated.save })
    writeFileSync(source, 't("common:save")')
    const valid = checkTranslations(project.root, args)
    expect(valid.status, valid.output).toBe(0)
    writeFileSync(source, code)
    const invalid = checkTranslations(project.root, args)
    expect(invalid.status, invalid.output).toBe(1)
    expect(invalid.output).toContain(message)
  } finally {
    rmSync(project.root, { recursive: true })
  }
})
