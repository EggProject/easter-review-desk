import { config } from "@easter-review-desk/browser-harness/config"
import { promisify } from "node:util"
import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Effect, Schema } from "effect"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

const reportSchema = Schema.Struct({
  testResults: Schema.Array(Schema.Struct({
    assertionResults: Schema.Array(Schema.Struct({ fullName: Schema.String, status: Schema.String })),
  })),
})

it.effect("keeps service results isolated in either file order", () => Effect.gen(function* () {
  const folder = yield* tempFolder
  const entry = fileURLToPath(new URL("../../node_modules/vitest/vitest.mjs", import.meta.url))
  const packageDir = fileURLToPath(new URL("../..", import.meta.url))
  const launch = promisify(execFile)
  const run = async (signal: AbortSignal, files: string[], label: string, seed?: number) => {
    const orderFile = join(folder, `${label}.order`)
    const reportFile = join(folder, `${label}.json`)
    const { isolation, serial, reporter, outputFile } = config.harness
    const args = [entry, "run", "--experimental.viteModuleRunner=false", isolation, serial, reporter, `${outputFile}=${reportFile}`, ...files]
    if (seed !== undefined) args.push("--sequence.shuffle.files", `--sequence.seed=${String(seed)}`)
    await launch(config.stdio.runner, ["--bun", ...args], {
      signal,
      cwd: packageDir,
      env: { ...process.env, HARNESS_ORDER_FILE: orderFile },
      encoding: "utf8",
    })
    const report: unknown = JSON.parse(readFileSync(reportFile, "utf8"))
    const parsed = Schema.decodeUnknownSync(reportSchema)(report)
    return {
      results: parsed.testResults.flatMap((suite) => suite.assertionResults).sort((a, b) => a.fullName.localeCompare(b.fullName)),
      order: readFileSync(orderFile, "utf8").trim().split("\n"),
    }
  }
  const files = ["test/harness/replaced.test.ts", "test/harness/original.test.ts"]
  const [replaced, original, first, second] = yield* Effect.promise((signal) => Promise.all([
    run(signal, files.slice(0, 1), "replaced"),
    run(signal, files.slice(1), "original"),
    run(signal, files, "first", 1),
    run(signal, files, "second", 3),
  ]))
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
}))
