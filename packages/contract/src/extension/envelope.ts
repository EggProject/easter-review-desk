import { Schema } from "effect"

export const messageId = Schema.String.pipe(Schema.check(Schema.isMaxLength(100)))

const exactOwnKeys = (keys: ReadonlyArray<string>) =>
  Schema.makeFilter((value: unknown) => {
    if (typeof value !== "object" || value === null) return false
    const prototype = Reflect.getPrototypeOf(value)
    if (prototype !== Object.prototype && prototype !== null) return false
    const own = Reflect.ownKeys(value)
    return own.length === keys.length && keys.every((key) => own.includes(key))
  }, { message: "a capture message must be a plain object with exactly its own keys" })

export const envelope = <F extends Schema.Struct.Fields>(message: Schema.Struct<F>) =>
  Schema.Unknown.pipe(Schema.check(exactOwnKeys(Object.keys(message.fields))), Schema.decodeTo(message))
