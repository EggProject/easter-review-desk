import { config } from "@easter-review-desk/browser-harness/config"
import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { expect, it } from "@effect/vitest"
import { Schema } from "effect"

const entry = fileURLToPath(new URL("../../browser/extension-install/serve.ts", import.meta.url))

const origins = Schema.Struct({
  origins: Schema.Struct({ app: Schema.String, content: Schema.String, unrelated: Schema.String }),
})
const decodeOrigins = Schema.decodeUnknownSync(Schema.fromJsonString(origins))
const decodeLine = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Unknown))

type Origins = typeof origins.Type["origins"]
type Lines = AsyncIterator<string>

async function nextLine(lines: Lines) {
  const next = await lines.next()
  if (next.done === true) throw new Error("the fixtures ended before they printed the next line")
  return decodeLine(next.value)
}

async function withFixtures(use: (lines: Lines, origins: Origins) => Promise<void>) {
  const child = spawn("bun", [entry], { stdio: ["ignore", "pipe", "inherit"] })
  const exited = new Promise<void>((done) => { child.once("exit", () => { done() }) })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  try {
    const first = await lines.next()
    if (first.done === true) throw new Error("the fixtures ended before they reported their origins")
    await use(lines, decodeOrigins(first.value).origins)
  } finally {
    child.kill()
    await exited
  }
}

async function post(origin: string, body: string) {
  return (await fetch(`${origin}/report`, { method: "POST", body })).status
}

const png = { id: "app-capture", reply: "captured", image: { bytes: 4096, width: 1400, height: 1000 } }

it("listens on three distinct loopback ports and serves each origin its own page", async () => {
  await withFixtures(async (_lines, found) => {
    const urls = [found.app, found.content, found.unrelated].map((origin) => new URL(origin))
    expect(urls.map(({ protocol, hostname }) => [protocol, hostname])).toEqual(Array.from({ length: 3 }, () => [`${config.fixtures.scheme}:`, config.fixtures.host]))
    expect(new Set(urls.map(({ port }) => port)).size).toBe(3)
    for (const [origin, title] of [
      [found.app, "Review Desk app fixture"],
      [found.content, "Isolated HTML content"],
      [found.unrelated, "Unrelated page"],
    ] as const) {
      const page = await fetch(`${origin}/`)
      expect(page.status).toBe(200)
      expect(await page.text()).toContain(`<title>${title}</title>`)
      const script = await fetch(`${origin}/probe.js`)
      expect(script.status).toBe(200)
      expect(await script.text()).toContain("reviewDesk")
    }
    expect((await fetch(`${found.app}/missing`)).status).toBe(404)
  })
})

it("prints one line per valid report with the origin that received it", async () => {
  await withFixtures(async (lines, found) => {
    expect(await post(found.app, JSON.stringify(png))).toBe(204)
    expect(await nextLine(lines)).toEqual({ role: "app", report: png })

    const refusal = { id: "content-capture", reply: "refused", image: null }
    expect(await post(found.content, JSON.stringify(refusal))).toBe(204)
    expect(await nextLine(lines)).toEqual({ role: "content", report: refusal })
  })
})

it("rejects a report that is not JSON, has an unknown reply or carries a broken image, and prints nothing for it", async () => {
  await withFixtures(async (lines, found) => {
    expect(await post(found.app, "not json")).toBe(400)
    expect(await post(found.app, JSON.stringify({ ...png, reply: "granted" }))).toBe(400)
    expect(await post(found.app, JSON.stringify({ ...png, image: { bytes: 1.5, width: 1, height: 1 } }))).toBe(400)
    expect(await post(found.app, JSON.stringify({ ...png, id: "" }))).toBe(400)
    expect((await fetch(`${found.app}/report`)).status).toBe(404)

    // The first line after the rejected requests must be this valid report, so nothing was printed for the rejected ones.
    expect(await post(found.unrelated, JSON.stringify({ id: "later", reply: "refused", image: null }))).toBe(204)
    expect(await nextLine(lines)).toEqual({
      role: "unrelated",
      report: { id: "later", reply: "refused", image: null },
    })
  })
})
