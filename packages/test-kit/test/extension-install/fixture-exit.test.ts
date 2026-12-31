import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { startFixtures } from "@easter-review-desk/browser-harness/browser/extension-install/checks/fixtures"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"

it.effect("settles pending and subsequent capture requests when the fixture stops", () => Effect.gen(function* () {
  const entry = join(yield* tempFolder, "origins.mjs")
  yield* Effect.promise(async () => {
    await writeFile(entry, `
      import { MessageChannel } from "node:worker_threads"
      new MessageChannel().port1.ref()
      console.log(JSON.stringify({ origins: { app: "app", content: "content", unrelated: "unrelated" } }))
    `)
    const fixtures = await startFixtures(process.execPath, entry)
    const pending = expect(fixtures.nextReport("app")).rejects.toThrow("the fixture origins stopped")
    await fixtures.stop()
    await pending
    await expect(fixtures.nextReport("content")).rejects.toThrow("the fixture origins stopped")
  })
}))
