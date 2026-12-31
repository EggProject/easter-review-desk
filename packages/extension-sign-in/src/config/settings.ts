import { Schema } from "effect"
import { addressKey } from "../address-storage.ts"

const host = Schema.String.check(
  Schema.isMaxLength(253),
  Schema.isPattern(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/),
  Schema.makeFilter((value) => URL.canParse(`https://${value}`) && new URL(`https://${value}`).hostname === value),
)
const permissions = Schema.Literals(["storage", "sidePanel", "scripting", "identity"])
const configSchema = Schema.Struct({
  browser: Schema.Literal("chrome"),
  hostPermissions: Schema.Tuple([Schema.Literal("<all_urls>")]),
  permissions: Schema.Array(permissions).check(Schema.isUnique(), Schema.isMinLength(permissions.literals.length)),
  storageArea: Schema.Literal("local"),
  addressKey: Schema.Literal(addressKey),
  apiKeyPrefix: Schema.Literal("deskApiKey:"),
  reconnectMs: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 0x7fffffff })),
  protocols: Schema.NonEmptyArray(Schema.Literals(["http:", "https:"])).check(Schema.isUnique()),
  excludedHosts: Schema.NonEmptyArray(host).check(Schema.isUnique()),
  restrictedHost: host,
  restrictedPath: Schema.String.check(Schema.isPattern(/^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]*$/)),
  matches: Schema.NonEmptyArray(Schema.Literals(["*://*/*", "http://*/*", "https://*/*"])).check(Schema.isUnique()),
  runAt: Schema.Literals(["document_start", "document_end", "document_idle"]),
  liveScript: Schema.Literal("live-content.js"),
  persistAcrossSessions: Schema.Boolean,
  openPanelOnActionClick: Schema.Boolean,
  allFrames: Schema.Boolean,
  matchOriginAsFallback: Schema.Boolean,
  noScriptStartedPostMessage: Schema.Boolean,
  holdInputWhileDraft: Schema.Boolean,
}).check(
  Schema.makeFilter(({ excludedHosts, restrictedHost, restrictedPath }) =>
    (excludedHosts.some(hostname => hostname === "chromewebstore.google.com") &&
      restrictedHost === "chrome.google.com" && "/webstore".startsWith(restrictedPath)) || "Chrome store pages must remain excluded"),
  Schema.makeFilter(({ excludedHosts, restrictedHost }) =>
    !excludedHosts.includes(restrictedHost) || "The path restriction is shadowed by a host exclusion"),
  Schema.makeFilter(({ matches, protocols }) =>
    (matches.includes("*://*/*")
      ? matches.length === 1 && protocols.length === 2
      : matches.length === protocols.length && protocols.every((protocol) => matches.includes(`${protocol}//*/*`))) ||
    "Script matches must cover exactly the capture protocols"),
)

const decode = Schema.decodeUnknownSync(configSchema, { onExcessProperty: "error" })

export function decodeConfig(input: unknown) {
  const value = decode(input)
  for (const field of Object.values(value)) {
    if (Array.isArray(field)) Object.freeze(field)
  }
  return Object.freeze(value)
}

export type ExtensionSettings = ReturnType<typeof decodeConfig>
