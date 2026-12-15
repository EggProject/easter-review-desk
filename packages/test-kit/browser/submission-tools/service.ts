import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { Schema } from "effect"

const entry = fileURLToPath(new URL("../../../../apps/mcp/test/tools/submissions/serve.ts", import.meta.url))
const decodeService = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ url: Schema.String })))

export async function withService(folder: string, mode: "seed" | "restart", use: (url: string) => Promise<void>) {
  const child = spawn("bun", [entry, folder, mode], { stdio: ["ignore", "pipe", "inherit"] })
  const closed = once(child, "close")
  const lines = createInterface({ input: child.stdout })
  try {
    const first = await Promise.race([
      lines[Symbol.asyncIterator]().next(),
      closed.then(() => { throw new Error("Submission server exited before reporting its address") }),
    ])
    if (first.done) throw new Error("Missing submission server address")
    await use(decodeService(first.value).url)
  } finally {
    lines.close()
    child.kill()
    await closed
  }
}
