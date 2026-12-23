import { Refused } from "@easter-review-desk/contract/http/reviews/responses"
import { expect, it } from "@effect/vitest"
import { spawnSync } from "node:child_process"
import { mkdtempDisposableSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const compiler = fileURLToPath(new URL("bin/tsc", import.meta.resolve("typescript/package.json")))

const translations = `import type { Refused } from "./responses"
import type { TFunction } from "i18next"

export const refused = {
  kind: (t) => t("server.refused.kind"),
  option: (t) => t("server.refused.option"),
  note: (t) => t("server.refused.note"),
  status: (t) => t("server.refused.status"),
  reason: (t) => t("server.refused.reason"),
  author: (t) => t("server.refused.author"),
  unreviewed: (t) => t("server.refused.unreviewed"),
  round: (t) => t("server.refused.round"),
  number: (t) => t("server.refused.number"),
} satisfies Record<Refused["reason"], (t: TFunction) => string>`

it("requires a translation when the contract adds a refusal reason", () => {
  using project = mkdtempDisposableSync(join(tmpdir(), "review-desk-refused-"))
  const cwd = project.path
  writeFileSync(join(cwd, "translations.ts"), translations)
  writeFileSync(join(cwd, "tsconfig.json"), JSON.stringify({
    compilerOptions: {
      strict: true, skipLibCheck: true, types: [], module: "preserve", target: "ES2023",
      paths: {
        effect: [fileURLToPath(new URL("index.d.ts", import.meta.resolve("effect")))],
        i18next: [fileURLToPath(new URL("index.d.ts", import.meta.resolve("i18next/package.json")))],
      },
    },
  }))

  function check(reasons: readonly string[]) {
    writeFileSync(join(cwd, "responses.ts"), `import { Schema } from "effect"
export class Refused extends Schema.TaggedError<Refused>()("Refused", {
  reason: Schema.Literals(${JSON.stringify(reasons)}),
}) {}`)
    const result = spawnSync(process.execPath, [compiler, "--noEmit", "--pretty", "false", "--locale", "en"], { cwd, encoding: "utf8" })
    if (result.error) throw result.error
    return { status: result.status, output: result.stdout + result.stderr }
  }

  const reasons = Refused.fields.reason.literals
  expect(check(reasons)).toEqual({ status: 0, output: "" })
  const invalid = check([...reasons, "unmapped"])
  expect(invalid.status, invalid.output).toBeGreaterThan(0)
  expect(invalid.output.match(/error TS\d+/gu)).toEqual(["error TS1360"])
  expect(invalid.output).toMatch(/^translations\.ts\(\d+,\d+\): error TS1360:/u)
  expect(invalid.output).toContain("Property 'unmapped' is missing in type")
})
