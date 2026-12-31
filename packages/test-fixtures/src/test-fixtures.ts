import { readFileSync } from "node:fs"
import { Schema } from "effect"

const decision = Schema.Struct({
  decisionId: Schema.String, outcome: Schema.String, optionId: Schema.String, note: Schema.String,
})
const marker = Schema.Struct({
  n: Schema.Int, note: Schema.String, sideId: Schema.String, width: Schema.Int, x: Schema.Number, y: Schema.Number,
  w: Schema.Number, h: Schema.Number, color: Schema.String,
})
const cropSpec = Schema.Struct({ width: Schema.Int, height: Schema.Int, channels: Schema.Int, background: Schema.String })
export const golden = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  at: Schema.String, title: Schema.String, option: Schema.String, decision, marker, crop: cropSpec,
})), { onExcessProperty: "error" })(
  readFileSync(new URL("../../test-kit/goldens/assembled-mcp/decision.json", import.meta.url), "utf8"),
)
export const pair = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  kind: Schema.Literal("before-after"), title: Schema.String, question: Schema.String,
  sides: Schema.Array(Schema.Struct({
    id: Schema.String, label: Schema.String,
    shots: Schema.Array(Schema.Struct({ src: Schema.String, commit: Schema.String, width: Schema.Int })),
  })),
  options: Schema.Array(Schema.Struct({
    id: Schema.String, label: Schema.String, description: Schema.String, recommended: Schema.Boolean,
  })),
})), { onExcessProperty: "error" })(
  readFileSync(new URL("../../test-kit/fixtures/assembled-mcp/pair.json", import.meta.url), "utf8"),
)
