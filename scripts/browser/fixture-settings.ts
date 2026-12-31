import { Schema } from "effect"
import server from "../../apps/server/config.json" with { type: "json" }
import web from "../../apps/web/config.json" with { type: "json" }

const assets = Schema.decodeUnknownSync(Schema.Struct({
  web: Schema.NonEmptyString, document: Schema.NonEmptyString,
}))(server.static)

export const fixtureSettings = {
  staticFiles: [assets.web, assets.document],
  thumbnails: Schema.decodeUnknownSync(Schema.Struct({
    list: Schema.Int, preview: Schema.Int, perSide: Schema.Int, minimum: Schema.Int,
  }))(web.thumbnails),
}
