import { config } from "../../src/config.ts"
import { spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { tempFolder } from "../../src/effect/temp-folder.ts"

const reportSchema = Schema.Struct({
  testResults: Schema.Array(Schema.Struct({
    assertionResults: Schema.Array(Schema.Struct({ fullName: Schema.String, status: Schema.String })),
  })),
})

it.effect("keeps service results isolated in either file order", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  const entry = fileURLToPath(new URL("../../node_modules/vitest/vitest.mjs", import.meta.url))
  const packageDir = fileURLToPath(new URL("../..", import.meta.url))
  const run = (files: string[], label: string, seed?: number) => {
    const orderFile = join(folder, `${label}.order`)
    const reportFile = join(folder, `${label}.json`)
    const { isolation, serial, reporter, outputFile } = config.harness
    const args = [entry, "run", isolation, serial, reporter, `${outputFile}=${reportFile}`, ...files]
    if (seed !== undefined) args.push("--sequence.shuffle.files", `--sequence.seed=${String(seed)}`)
    const child = spawnSync(process.execPath, args, {
      cwd: packageDir,
      env: { ...process.env, HARNESS_ORDER_FILE: orderFile },
      encoding: "utf8",
    })
    expect(child.status, `${child.stdout}\n${child.stderr}`).toBe(0)
    const report: unknown = JSON.parse(readFileSync(reportFile, "utf8"))
    const parsed = Schema.decodeUnknownSync(reportSchema)(report)
    return {
      results: parsed.testResults.flatMap((suite) => suite.assertionResults).sort((a, b) => a.fullName.localeCompare(b.fullName)),
      order: readFileSync(orderFile, "utf8").trim().split("\n"),
    }
  }
  const replaced = run(["test/harness/replaced.test.ts"], "replaced")
  const original = run(["test/harness/original.test.ts"], "original")
  const first = run(["test/harness/replaced.test.ts", "test/harness/original.test.ts"], "first", 1)
  const second = run(["test/harness/replaced.test.ts", "test/harness/original.test.ts"], "second", 3)
  expect(replaced.order).toEqual(["replaced"])
  expect(original.order).toEqual(["original"])
  expect(first.order).toEqual([...second.order].reverse())
  expect(first.order.toSorted()).toEqual(["original", "replaced"])
  const expected = [...replaced.results, ...original.results].sort((a, b) => a.fullName.localeCompare(b.fullName))
  expect(expected).toEqual([
    { fullName: "reads the original", status: "passed" },
    { fullName: "reads the replacement", status: "passed" },
  ])
  expect(first.results).toEqual(expected)
  expect(second.results).toEqual(expected)
}), 30_000)
