import { Schema } from "effect"

export const Language = Schema.Literals(["hu", "en"])
export type Language = typeof Language.Type
