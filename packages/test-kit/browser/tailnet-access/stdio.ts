import { spawn } from "node:child_process"
import { once } from "node:events"
import { writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { createInterface } from "node:readline"
import { CLIENT_CAPABILITIES_META_KEY, PROTOCOL_VERSION_META_KEY } from "@modelcontextprotocol/client"
import { expect } from "@playwright/test"
import { Schema } from "effect"
import { html, member, meta } from "../../test/docs/examples.ts"
import { zipBytes } from "../app-routes/zip.ts"
import { desk, type Deployment } from "./service.ts"

const result = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.Number, result: Schema.Unknown }))
const sent = Schema.decodeUnknownSync(Schema.Struct({ structuredContent: Schema.Struct({
  id: Schema.NonEmptyString, round: Schema.Literal(1), url: Schema.NonEmptyString, delivery: Schema.Literal("neither"),
}) }))
type Sent = ReturnType<typeof sent>["structuredContent"]
export type Review = Omit<Sent, "url">
export const note = "A kosár rendben van."

export async function startMcp(folder: string, deployment: Deployment) {
  const child = spawn("bun", [resolve(import.meta.dirname, "../../../../apps/mcp/src/main.ts"), "--server", desk], {
    cwd: folder, stdio: ["pipe", "pipe", "ignore"],
    env: { ...process.env, HOME: folder, TMPDIR: folder,
      CLAUDE_CODE_SESSION_ID: crypto.randomUUID(), NODE_EXTRA_CA_CERTS: deployment.certificate },
  })
  await once(child, "spawn")
  const closed = once(child, "close")
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let id = 0
  async function rpc(method: string, params: object = {}) {
    const _meta = { [PROTOCOL_VERSION_META_KEY]: "2026-07-28", [CLIENT_CAPABILITIES_META_KEY]: {} }
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, id: ++id, params: { ...params, _meta } }) + "\n")
    const line = await lines.next()
    if (line.done) throw new Error("Missing stdio response")
    const reply = result(JSON.parse(line.value))
    expect(reply.id).toBe(id)
    return reply.result
  }
  async function close() {
    if (!child.stdin.writableEnded) child.stdin.end()
    await closed
    expect(child.exitCode).toBe(0)
  }
  async function submit(decide: (review: Review, url: string) => Promise<string>) {
    const upload = join(folder, "cart.zip")
    await writeFile(upload, await zipBytes([{ name: member, bytes: Buffer.from(html) }]))
    const uri = "skill://review-desk/SKILL.md"
    expect(await rpc("server/discover")).toHaveProperty("instructions", expect.stringContaining(uri))
    const resource = await rpc("resources/read", { uri })
    expect(resource).toMatchObject({ contents: [{ uri }] })
    expect(resource).toHaveProperty("contents.0.text", expect.any(String))
    const listed = Schema.decodeUnknownSync(Schema.Struct({
      tools: Schema.Array(Schema.Struct({ name: Schema.String })),
    }))(await rpc("tools/list"))
    expect(listed.tools.map(tool => tool.name)).toEqual(expect.arrayContaining(["review_send", "review_get"]))
    const { title, question, page, tags, kind, issueKey, html: { widths, flavor, states } } = meta
    const { structuredContent: { url, ...review } } = sent(await rpc("tools/call", { name: "review_send", arguments: {
      title, question, page, tags, kind, issue: issueKey, upload, html: { widths, flavor, panes: [{ id: "a", ...states[0] }] },
    } }))
    expect(url).toBe(desk + "/?review=" + review.id)
    console.log("Discovery and tool list verified, review_send", review)
    const decisionId = await decide(review, url)
    const read = await rpc("tools/call", { name: "review_get", arguments: { review_id: review.id } })
    expect(read).toMatchObject({ structuredContent: { decisionId, note, outcome: "accepted" } })
    console.log("review_get", { decisionId, note, outcome: "accepted" })
    return { ...review, decisionId }
  }
  return { submit, close }
}
