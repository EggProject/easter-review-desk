import { redeemPath } from "@easter-review-desk/identity/html"
import { htmlPrefix, frameBindingPath } from "@easter-review-desk/frame-messages/frame-messages"
import { queriesPrefix } from "@easter-review-desk/http-contract/queries/group"
import { submissionsRoutes } from "@easter-review-desk/http-contract/submissions/group"
import { type Settings, isExtensionOrigin } from "../config.ts"
import { Schema } from "effect"
import type { ServerConfig } from "./config.ts"

export const apiPrefix = `${queriesPrefix}/`
export const submissionPath = (settings: Settings) => submissionsRoutes.submit + settings.extension.submissionSuffix
const extensionTokenPath = "/api/auth/oauth2/token"

export class ConflictingAuthority extends Schema.TaggedError<ConflictingAuthority>()("ConflictingAuthority", {
  authority: Schema.String,
}) {}

export type ListenerRole = "shared" | "desk" | "html"

const refuse = (reason: "UntrustedHost" | "UntrustedOrigin") =>
  Response.json({ _tag: "RequestRefused", reason }, { status: 403 })

// Trust depends on the listener settings only, not on the database.
export const requestTrust = (settings: Settings) => (config: Omit<ServerConfig, "database">, port: number) => {
  const extension = settings.extension
  const targets = new Map<string, URL>()
  const local = (name: string) => new URL(`http://${name}:${String(port)}`)
  const listener = local(config.host.includes(":") ? `[${config.host}]` : config.host)
  const wildcard = settings.wildcards.some((name) => name === listener.hostname)
  const desk = config.deskOrigin ? new URL(config.deskOrigin) : wildcard ? local(settings.wildcardDestination) : listener
  const html = config.htmlOrigin && new URL(config.htmlOrigin)
  const addresses = settings.aliases.map(local)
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
  const check = (request: Request, role: ListenerRole = "shared"): Response | string => {
    const authority = request.headers.get("host")?.toLowerCase()
    const target = authority && targets.get(authority)
    if (!target || (role !== "shared" && (target === html) !== (role === "html"))) return refuse("UntrustedHost")
    const { pathname } = new URL(request.url)
    const binding = pathname === frameBindingPath || pathname === redeemPath
    if (html && (target === html) !== (binding || pathname.startsWith(htmlPrefix))) return refuse("UntrustedHost")
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return pathname
    const origin = request.headers.get("origin")
    if (binding) return origin === desk.origin ? pathname : refuse("UntrustedOrigin")
    if (origin === null || origin === target.origin) return pathname
    if (request.method === extension.method && pathname === submissionPath(settings) &&
      origin.startsWith(extension.origin) && isExtensionOrigin(origin)) return pathname
    if (request.method === "POST" && pathname === extensionTokenPath && target !== html &&
      settings.auth.extensionOrigins.includes(origin)) return pathname
    return refuse("UntrustedOrigin")
  }
  return { desk, check }
}
