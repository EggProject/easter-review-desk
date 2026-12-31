import { config as defaults } from "@easter-review-desk/browser-harness/config"
import { writeFile } from "node:fs/promises"
import { createRequire } from "node:module"
import type { TestInfo } from "@playwright/test"

const requireTest = createRequire(createRequire(import.meta.url).resolve("@playwright/test/package.json"))
const requirePlaywright = createRequire(requireTest.resolve("playwright/package.json"))

function compare(actual: Buffer, expected: Buffer): unknown {
  // The shared Playwright snapshot template points outside this suite's writable golden directory.
  const bundle: unknown = requirePlaywright("playwright-core/lib/coreBundle")
  if (
    typeof bundle !== "object" || bundle === null || !("utils" in bundle) ||
    typeof bundle.utils !== "object" || bundle.utils === null || !("getComparator" in bundle.utils) ||
    typeof bundle.utils.getComparator !== "function"
  ) throw new Error("Playwright's image comparator is unavailable")

  const comparator: unknown = Reflect.apply(bundle.utils.getComparator, undefined, ["image/png"])
  if (typeof comparator !== "function") throw new Error("Playwright did not supply a PNG comparator")
  const result: unknown = Reflect.apply(comparator, undefined, [actual, expected, { maxDiffPixels: defaults.rendering.maxDiffPixels, threshold: defaults.rendering.threshold }])
  return result
}

export async function expectCartPicture(actual: Buffer, golden: Buffer, testInfo: TestInfo): Promise<void> {
  const result = compare(actual, golden)
  if (result === null) return
  if (
    typeof result !== "object" || !("errorMessage" in result) || typeof result.errorMessage !== "string" ||
    !("diff" in result) || typeof result.diff !== "function"
  ) throw new Error("Playwright did not supply a picture difference")

  const diff: unknown = Reflect.apply(result.diff, result, [])
  if (!Buffer.isBuffer(diff)) throw new Error("Playwright did not return a PNG difference")
  const path = testInfo.outputPath("cart-diff.png")
  await writeFile(path, diff)
  await testInfo.attach("cart-diff", { path, contentType: "image/png" })
  throw new Error(result.errorMessage)
}
