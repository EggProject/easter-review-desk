import { frameBindingPath } from "@easter-review-desk-mcp/contract/frame/messages"
import { Schema } from "effect"
import type { ServerConfig } from "./config.ts"

export class ConflictingAuthority extends Schema.TaggedError<ConflictingAuthority>()("ConflictingAuthority", {
  authority: Schema.String,
}) {}

export type ListenerRole = "shared" | "desk" | "html"

const refuse = (reason: "UntrustedHost" | "UntrustedOrigin") =>
  Response.json({ _tag: "RequestRefused", reason }, { status: 403 })

export const requestTrust = (config: ServerConfig, port: number) => {
  const targets = new Map<string, URL>()
  const local = (name: string) => new URL(`http://${name}:${String(port)}`)
  const listener = local(config.host.includes(":") ? `[${config.host}]` : config.host)
  const wildcard = listener.hostname === "0.0.0.0" || listener.hostname === "[::]"
  const desk = config.deskOrigin ? new URL(config.deskOrigin) : wildcard ? local("127.0.0.1") : listener
  const html = config.htmlOrigin && new URL(config.htmlOrigin)
  const addresses = ["localhost", "127.0.0.1", "[::1]"].map(local)
  if (!wildcard) addresses.push(listener)
  if (config.deskOrigin) addresses.push(desk)
  if (html) addresses.push(html)
  for (const url of addresses) {
    const authorities = [url.host]
    if (!url.port) authorities.push(`${url.host}:${url.protocol === "https:" ? "443" : "80"}`)
    for (const authority of authorities) {
      const previous = targets.get(authority)
      if (previous && (url === html || previous.origin !== url.origin)) {
        return new ConflictingAuthority({ authority })
      }
      targets.set(authority, url)
    }
  }
  const extension = config.extensionId && `chrome-extension://${config.extensionId}`

  const check = (request: Request, role: ListenerRole = "shared"): Response | string => {
    const authority = request.headers.get("host")?.toLowerCase()
    const target = authority && targets.get(authority)
    if (!target || (role !== "shared" && (target === html) !== (role === "html"))) return refuse("UntrustedHost")
    const { pathname } = new URL(request.url)
    const binding = pathname === frameBindingPath
    if (html && (target === html) !== (binding || pathname.startsWith("/html/"))) return refuse("UntrustedHost")
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return pathname
    const origin = request.headers.get("origin")
    if (binding) return origin === desk.origin ? pathname : refuse("UntrustedOrigin")
    if (origin === null || origin === target.origin) return pathname
    if (origin === extension && request.method === "POST" && pathname === "/api/submissions/") return pathname
    return refuse("UntrustedOrigin")
  }
  return { desk, check }
}
