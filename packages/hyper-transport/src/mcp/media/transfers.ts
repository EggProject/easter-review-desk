import { mediaPrefix } from "@easter-review-desk/http-contract/media/group"
import { createSecretKey, hkdfSync, randomUUID } from "node:crypto"
import { SignJWT, jwtVerify } from "jose"
import { Schema } from "effect"
import type { Settings } from "../../config.ts"

export const fileInfo = (limits: Settings["mcp"]) => Schema.Struct({
  name: Schema.String.check(Schema.isPattern(/^[^/\\\x00-\x1f]+$/)),
  type: Schema.Literals(limits.types),
  size: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: limits.maxBytes })),
})
type Slot = { info: ReturnType<typeof fileInfo>["Type"]; session: string; expiry: number; claimed?: boolean; file?: File }
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'"
const refused = () => new Response(null, { status: 403 })

export function transfers(limits: Settings["mcp"], desk: string, secret: string, now: () => number) {
  const key = createSecretKey(Buffer.from(hkdfSync("sha256", secret, "", "Review Desk MCP transfers", 32)))
  const pending = new Map<string, Slot>()
  const expires = () => Math.floor(now() / 1000) + limits.transferSeconds
  async function sign(method: string, sub: string, expiry: number) {
    const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(sub)
      .setAudience(method).setExpirationTime(expiry).sign(key)
    return desk + "/mcp/file?ticket=" + token
  }
  return {
    fileInfo: fileInfo(limits),
    async issue(info: ReturnType<typeof fileInfo>["Type"], session: string) {
      for (const [id, slot] of pending) if (slot.expiry * 1000 <= now()) pending.delete(id)
      if (pending.size >= limits.maxPending) throw new Error("Upload capacity reached")
      const id = randomUUID()
      const expiry = expires()
      pending.set(id, { info, session, expiry })
      const url = await sign("PUT", id, expiry)
      const curl = "curl --fail -X PUT -H " + quote("Content-Type: " + info.type) +
        " --data-binary " + quote("@./" + info.name) + " " + quote(url)
      return { status: "upload_required" as const, url, curl, expiresAt: new Date(expiry * 1000).toISOString() }
    },
    take(id: string, session: string) {
      const slot = pending.get(id)
      if (!slot?.file || slot.expiry * 1000 <= now() || slot.session !== session) throw new Error("Invalid upload reference")
      pending.delete(id)
      return slot.file
    },
    async download(src: string) {
      if (!src.startsWith(mediaPrefix) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*(?:%2F[1-9][0-9]*\.png)?$/.test(src.slice(mediaPrefix.length))) {
        throw new Error("Invalid picture path")
      }
      return sign("GET", src, expires())
    },
    async handle(request: Request, dispatch: (request: Request) => Promise<Response>) {
      const token = new URL(request.url).searchParams.get("ticket") ?? ""
      const verified = await jwtVerify(token, key, {
        algorithms: ["HS256"], audience: request.method, currentDate: new Date(now()),
      }).catch(() => undefined)
      const id = verified?.payload.sub
      if (!id) return refused()
      if (request.method === "GET") return dispatch(new Request(desk + id, { signal: request.signal }))
      const slot = pending.get(id)
      if (!slot || slot.claimed || request.method !== "PUT") return refused()
      slot.claimed = true
      const { name, size, type } = slot.info
      if (request.headers.get("content-type") !== type || request.headers.get("content-length") !== String(size)) return refused()
      const bytes = await request.arrayBuffer()
      if (bytes.byteLength !== size || now() >= slot.expiry * 1000) return refused()
      slot.file = new File([bytes], name, { type })
      return Response.json({ upload: id })
    },
  }
}
export type Transfers = ReturnType<typeof transfers>
