import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { readFile, readdir } from "node:fs/promises"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

// The remote cache carries these bundles to a checkout at another place.
it.live("builds server bundles that name no path of this checkout", () => Effect.promise(async () => {
  const checkout = fileURLToPath(new URL("../../../../", import.meta.url))
  const dist = fileURLToPath(new URL("../../dist/", import.meta.url))
  const bundles = (await readdir(dist, { recursive: true })).filter(name => name.endsWith(".js"))
  expect(bundles).toEqual(expect.arrayContaining(["integration/worker/server-entry.js", "runtime/main.js"]))
  const naming = await Promise.all(bundles.map(async name => (await readFile(join(dist, name), "utf8")).includes(checkout) ? name : undefined))
  expect(naming.filter(Boolean)).toEqual([])
}))
