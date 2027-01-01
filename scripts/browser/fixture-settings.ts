import { Schema } from "effect"
import { serverData } from "./server-settings.mts"
import { config } from "@easter-review-desk/review-state/config"

const assets = Schema.decodeUnknownSync(Schema.Struct({
  web: Schema.NonEmptyString, document: Schema.NonEmptyString,
}))(serverData.static)

export const fixtureSettings = {
  staticFiles: [assets.web, assets.document],
  thumbnails: config.thumbnails,
}
