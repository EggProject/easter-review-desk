import { appendFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { Effect } from "effect"

export const observeSubmissions = Effect.fnUntraced(function* (dataFolder: string, sample: () => Promise<unknown>) {
  const parent = dirname(dataFolder)
  yield* Effect.promise(async () => Bun.write(join(parent, "sample.json"), JSON.stringify(await sample())))
  return (request: Request) => {
    if (request.method === "POST" && new URL(request.url).pathname === "/api/submissions/") {
      appendFileSync(join(parent, "origins"), (request.headers.get("origin") ?? "absent") + "\n")
    }
  }
})
