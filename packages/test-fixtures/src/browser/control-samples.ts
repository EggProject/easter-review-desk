import { Schema } from "effect"
import { ExampleLabels } from "./control-labels.ts"

export const ExampleProps = Schema.Struct({
  labels: ExampleLabels,
  onEscape: Schema.optional(Schema.Literals(["refuse", "target", "none"])),
  images: Schema.Struct({
    logo: Schema.NonEmptyString,
    inverseLogo: Schema.NonEmptyString,
    mark: Schema.NonEmptyString,
  }),
})
