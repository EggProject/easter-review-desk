import { Schema } from "effect"
import server from "../../apps/server/config.json" with { type: "json" }
import { config } from "@easter-review-desk/review-state/config"

const assets = Schema.decodeUnknownSync(Schema.Struct({
  web: Schema.NonEmptyString, document: Schema.NonEmptyString,
}))(server.static)

export const fixtureSettings = {
  staticFiles: [assets.web, assets.document],
  thumbnails: config.thumbnails,
}
