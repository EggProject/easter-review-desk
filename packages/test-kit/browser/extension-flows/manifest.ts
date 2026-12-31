import { Schema } from "effect"

const permissions = Schema.Array(Schema.Literals(["identity", "scripting", "sidePanel", "storage"])).check(
  Schema.isUnique(), Schema.isBetweenLength(4, 4),
)
const origins = Schema.Array(Schema.Literals(["*://*/*", "<all_urls>"])).check(
  Schema.isUnique(), Schema.isBetweenLength(2, 2),
)

const manifest = Schema.Struct({
  manifest_version: Schema.Literal(3),
  minimum_chrome_version: Schema.Literal("148"),
  message_serialization: Schema.Literal("structured_clone"),
  permissions,
  host_permissions: Schema.Tuple([Schema.Literal("<all_urls>")]),
})

export const decodeManifest = Schema.decodeUnknownSync(Schema.fromJsonString(manifest))
export const decodeIdentity = Schema.decodeUnknownSync(Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^[a-p]{32}$/)),
  redirect: Schema.String,
  manifest,
  granted: Schema.Struct({ permissions, origins }),
}))
