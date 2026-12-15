import { Schema } from "effect"

const DisabledControl = Schema.Struct({
  label: Schema.String,
  disabledAttr: Schema.Literals(["disabled", "aria-disabled"]),
  disabledValue: Schema.optional(Schema.String),
  opacity: Schema.String,
})

const BatchResultsGoldenSchema = Schema.Struct({
  recordedWith: Schema.String,
  viewport: Schema.Struct({
    width: Schema.Number,
    height: Schema.Number,
    deviceScaleFactor: Schema.Number,
  }),
  reviewId: Schema.String,
  emptyText: Schema.String,
  agentNote: Schema.String,
  agentRect: Schema.Struct({
    x: Schema.Number,
    y: Schema.Number,
    w: Schema.Number,
    h: Schema.Number,
  }),
  controls: Schema.Struct({
    returnButton: DisabledControl,
    remainingButton: DisabledControl,
    closeButton: DisabledControl,
  }),
  scenes: Schema.Struct({
    sorozat: Schema.Struct({
      firstOpenId: Schema.String,
      secondOpenId: Schema.String,
      markNote: Schema.String,
      rect: Schema.Struct({
        left: Schema.String,
        top: Schema.String,
        width: Schema.String,
        height: Schema.String,
      }),
      reopenedId: Schema.String,
    }),
    sorozatAtnezett: Schema.Struct({
      color: Schema.String,
      shape: Schema.String,
      markNote: Schema.String,
      wholeNote: Schema.String,
    }),
    sorozatRendbenKerdes: Schema.Struct({
      markNote: Schema.String,
      wholeNote: Schema.String,
      question: Schema.String,
      description: Schema.String,
      cancel: Schema.String,
      confirm: Schema.String,
    }),
  }),
})

export type BatchResultsGolden = typeof BatchResultsGoldenSchema.Type

export const goldenFile = new URL(
  "../../goldens/batch-results/prototype.json",
  import.meta.url
)

export const decodeGolden = Schema.decodeUnknownSync(BatchResultsGoldenSchema)
