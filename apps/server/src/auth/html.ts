import { SignJWT, jwtVerify } from "jose"
import { createSecretKey, hkdfSync } from "node:crypto"
import type { Identity } from "./identity.ts"

export const redeemPath = "/html/.session"
const cookie = "__Host-desk-html"

export function htmlSession(auth: Identity, secret: string, origin: string) {
  const key = createSecretKey(Buffer.from(hkdfSync("sha256", secret, "", "Review Desk HTML", 32)))
  const algorithm = "HS256"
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
      const id = crypto.randomUUID()
      const { internalAdapter } = await auth.$context
      await internalAdapter.createVerificationValue({
        identifier: "html-ticket:" + id, value: session.id, expiresAt: session.expiresAt,
      })
      return new SignJWT({}).setProtectedHeader({ alg: algorithm, typ: "html-ticket" }).setJti(id).setSubject(session.id)
        .setAudience(origin).setExpirationTime(session.expiresAt).sign(key)
    },
    async redeem(request: Request, desk: string) {
      const headers = new Headers({
        "access-control-allow-origin": desk, "access-control-allow-credentials": "true", "cache-control": "no-store",
      })
      const ticket = request.method === "POST" && request.headers.get("origin") === desk ? await request.text() : ""
      const denied = () => new Response(null, { status: 401, headers })
      const claims = ticket ? await live(ticket, "html-ticket") : undefined
      if (!claims?.jti || !claims.sub || !claims.exp) return denied()
      const { internalAdapter } = await auth.$context
      const record = await internalAdapter.consumeVerificationValue("html-ticket:" + claims.jti)
      if (record?.value !== claims.sub) return denied()
      const credential = await new SignJWT({}).setProtectedHeader({ alg: algorithm, typ: "html-cookie" })
        .setSubject(claims.sub).setAudience(origin).setExpirationTime(claims.exp).sign(key)
      // An opaque sandbox changes the CHIPS ancestor bit on same-site subrequests.
      // Same-site frames use the sandbox's explicit SameSite=None permission.
      const partition = request.headers.get("sec-fetch-site") === "cross-site" ? "; Partitioned" : ""
      headers.set("set-cookie", `${cookie}=${credential}; Path=/; HttpOnly; Secure; SameSite=None${partition}`)
      return new Response(null, { status: 204, headers })
    },
    async permits(request: Request) {
      const ticket = new Bun.CookieMap(request.headers.get("cookie") ?? "").get(cookie)
      return ticket !== null && await live(ticket, "html-cookie") !== undefined
    },
  }
}
