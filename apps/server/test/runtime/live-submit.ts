import { runMain } from "../../src/runtime/run-main.ts"
import { appendFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Effect } from "effect"
import { runServerCommand } from "../../src/runtime/config.ts"
import { serve } from "../../src/runtime/serve.ts"
import { cartSubmission } from "../submissions/cart.ts"

runMain(runServerCommand(Bun.argv.slice(2), (config) => Effect.gen(function* () {
  const parent = dirname(config.dataFolder)
  yield* Effect.promise(async () => Bun.write(join(parent, "sample.json"), JSON.stringify(await cartSubmission())))
  return yield* serve(config, (request) => {
    if (request.method === "POST" && new URL(request.url).pathname === "/api/submissions/") {
      appendFileSync(join(parent, "origins"), (request.headers.get("origin") ?? "absent") + "\n")
    }
  })
})))
