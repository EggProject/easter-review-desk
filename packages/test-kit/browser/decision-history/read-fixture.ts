import { Schema } from "effect"

const Round = Schema.Struct({
  reviewId: Schema.String,
  round: Schema.Number,
  question: Schema.String,
  hashes: Schema.Tuple([Schema.String, Schema.String]),
})

const Saved = Schema.Struct({ id: Schema.String, note: Schema.String })

export const history = Schema.decodeUnknownSync(Schema.Struct({
  pair: Round, saved: Schema.Array(Saved),
}))

export const archive = Schema.decodeUnknownSync(Schema.Struct({
  first: Round,
  second: Round,
  original: Saved,
  latest: Saved,
}))
