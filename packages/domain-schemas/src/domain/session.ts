import { Schema } from "effect"

const exactKeys = Schema.Record(Schema.String, Schema.Unknown).check(
  Schema.makeFilter((value) => Object.keys(value).every((key) => key === "id" || key === "folder")),
)
export const Session = exactKeys.pipe(Schema.decodeTo(Schema.Struct({ id: Schema.String, folder: Schema.String })))
export type Session = typeof Session.Type
