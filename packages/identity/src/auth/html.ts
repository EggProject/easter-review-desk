import { SignJWT, jwtVerify } from "jose"
import { createSecretKey, hkdfSync } from "node:crypto"
import type { Identity } from "./identity.ts"

export const redeemPath = "/html/.session"
const cookie = "__Host-desk-html"

export function htmlSession(auth: Identity, secret: string, origin: string) {
  const key = createSecretKey(Buffer.from(hkdfSync("sha256", secret, "", "Review Desk HTML", 32)))
  const algorithm = "HS256"
  // Issued and not yet redeemed. A restart forgets them, and the next page load gets a new ticket.
  const pending = new Map<string, { sessionId: string; expiresAt: Date }>()
  async function dropDeadTickets() {
    const now = new Date()
    for (const [id, ticket] of pending) if (ticket.expiresAt <= now) pending.delete(id)
    const kept = [...pending]
    if (kept.length === 0) return
    const sessionIds = [...new Set(kept.map(([, ticket]) => ticket.sessionId))]
    const { adapter } = await auth.$context
    const sessions = await adapter.findMany<{ id: string }>({
      // Without a limit the adapter returns only its default page.
      model: "session", where: [{ field: "id", operator: "in", value: sessionIds }], limit: sessionIds.length,
    })
    const existing = new Set(sessions.map(({ id }) => id))
    // Only the tickets from before the read: its result says nothing about a later one.
    for (const [id, ticket] of kept) if (!existing.has(ticket.sessionId)) pending.delete(id)
  }
  async function live(ticket: string, typ: "html-ticket" | "html-cookie") {
    const verified = await jwtVerify(ticket, key, { algorithms: [algorithm], audience: origin, typ }).catch(() => undefined)
    if (!verified?.payload.sub || !verified.payload.exp) return
    const { adapter } = await auth.$context
    const session = await adapter.findOne<{ expiresAt: Date }>({
      model: "session", where: [{ field: "id", value: verified.payload.sub }],
    })
    if (session && session.expiresAt > new Date()) return verified.payload
  }
  return {
    async issue(session: { id: string; expiresAt: Date }) {
      await dropDeadTickets()
      const id = crypto.randomUUID()
      pending.set(id, { sessionId: session.id, expiresAt: session.expiresAt })
      return new SignJWT({}).setProtectedHeader({ alg: algorithm, typ: "html-ticket" }).setJti(id).setSubject(session.id)
        .setAudience(origin).setExpirationTime(session.expiresAt).sign(key)
    },
    async redeem(request: Request, desk: string) {
      const headers = {
        "access-control-allow-origin": desk, "access-control-allow-credentials": "true", "cache-control": "no-store",
      }
      const ticket = request.method === "POST" && request.headers.get("origin") === desk ? await request.text() : ""
      const denied = () => new Response(null, { status: 401, headers })
      const claims = ticket ? await live(ticket, "html-ticket") : undefined
      if (!claims?.jti || !claims.sub || !claims.exp) return denied()
      // No await between reading and removing the entry, so a ticket passes only once.
      const record = pending.get(claims.jti)
      pending.delete(claims.jti)
      if (record?.sessionId !== claims.sub) return denied()
      const credential = await new SignJWT({}).setProtectedHeader({ alg: algorithm, typ: "html-cookie" })
        .setSubject(claims.sub).setAudience(origin).setExpirationTime(claims.exp).sign(key)
      // An opaque sandbox changes the CHIPS ancestor bit on same-site subrequests.
      // Same-site frames use the sandbox's explicit SameSite=None permission.
      const partition = request.headers.get("sec-fetch-site") === "cross-site" ? "; Partitioned" : ""
      const response = new Response(null, { status: 204, headers })
      response.headers.set("set-cookie", `${cookie}=${credential}; Path=/; HttpOnly; Secure; SameSite=None${partition}`)
      return response
    },
    async permits(request: Request) {
      const ticket = new Bun.CookieMap(request.headers.get("cookie") ?? "").get(cookie)
      return ticket !== null && await live(ticket, "html-cookie") !== undefined
    },
  }
}
