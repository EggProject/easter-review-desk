import { Schema } from "effect"

export const messageId = Schema.String.pipe(Schema.check(Schema.isMaxLength(100)))

const plainObject = Schema.makeFilter((value: unknown) => {
  if (typeof value !== "object" || value === null) return false
  const prototype = Reflect.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}, { message: "a capture message must be a plain object" })

export const envelope = <S extends Schema.Constraint>(message: S) =>
  Schema.Unknown.pipe(Schema.check(plainObject), Schema.decodeTo(message))
