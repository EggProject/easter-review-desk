import { describe, expect, it } from "@effect/vitest"
import { Option, Schema } from "effect"
import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { hasExactStringFields, isCaptureReply, isCaptureRequest } from "@easter-review-desk/extension-messages/guard"
import { captureReply } from "@easter-review-desk/extension-messages/reply"
import { captureRequest } from "@easter-review-desk/extension-messages/request"

type Case = readonly [name: string, value: unknown]
type Message = Readonly<Record<string, string>>
interface Contract {
  readonly name: string
  readonly guard: (value: unknown) => boolean
  readonly decode: (value: unknown) => Option.Option<unknown>
  readonly own: readonly Message[]
  readonly other: readonly Message[]
}

const atLimit = "a".repeat(contractConfig.envelopeIdLength)
const overLimit = `${atLimit}a`
const dataUrl = "data:image/png;base64,AAAA"

const requests: readonly Message[] = [
  { reviewDesk: "hello", id: "hello-1" },
  { reviewDesk: "capture", id: "capture-1" },
  { reviewDesk: "hello", id: atLimit },
  { reviewDesk: "capture", id: "" },
]
const replies: readonly Message[] = [
  { reviewDesk: "ready", id: "ready-1", version: "1.0.0" },
  { reviewDesk: "refused", id: "refused-1" },
  { reviewDesk: "captured", id: "captured-1", dataUrl },
  { reviewDesk: "capture-failed", id: "failed-1", error: "no tab" },
  { reviewDesk: "ready", id: atLimit, version: "" },
  { reviewDesk: "refused", id: atLimit },
  { reviewDesk: "captured", id: atLimit, dataUrl: "data:image/png;base64," },
  { reviewDesk: "capture-failed", id: atLimit, error: "" },
]

const nonObjects: readonly Case[] = [
  ["null", null], ["undefined", undefined], ["zero", 0], ["number", 1], ["empty text", ""], ["text", "hello"],
  ["true", true], ["false", false], ["bigint", 1n], ["symbol", Symbol("hello")], ["function", () => undefined],
  ["empty array", []], ["empty object", {}], ["date", new Date(0)], ["map", new Map()],
]

// The same message, also with no prototype.
const accepted = (message: Message): readonly Case[] => {
  const bare = { ...message }
  Reflect.setPrototypeOf(bare, null)
  return [["plain", message], ["without a prototype", bare]]
}

const violations = (message: Message): readonly Case[] => {
  const hidden = { ...message }
  Object.defineProperty(hidden, "extra", { value: "x", enumerable: false })
  const foreign = { ...message }
  Reflect.setPrototypeOf(foreign, { inherited: true })
  const carrier = Object.assign(() => undefined, message)
  const fields = Object.keys(message).flatMap((key): readonly Case[] => {
    const rest = Object.fromEntries(Object.entries(message).filter(([name]) => name !== key))
    const inherited: unknown = Object.create({ [key]: message[key] }, Object.getOwnPropertyDescriptors(rest))
    const plainInherited = { ...rest }
    Reflect.setPrototypeOf(plainInherited, { [key]: message[key] })
    return [
      [`without ${key}`, rest],
      [`inherited ${key}`, inherited],
      [`inherited ${key} on a plain copy`, plainInherited],
      [`symbol in place of ${key}`, { ...rest, [Symbol(key)]: message[key] }],
      ...[1, null, undefined, true, {}, [message[key]], new String(message[key])]
        .map((value, index): Case => [`wrong type ${String(index)} of ${key}`, { ...message, [key]: value }]),
    ]
  })
  return [
    ...fields,
    ["extra field", { ...message, extra: "x" }],
    ["extra hidden field", hidden],
    ["extra symbol key", { ...message, [Symbol("extra")]: "x" }],
    ["all fields inherited", Object.create(message)],
    ["foreign prototype", foreign],
    ["array with the fields", Object.assign([], message)],
    ["function with the fields", carrier],
    ["message in an array", [message]],
    ["id over the limit", { ...message, id: overLimit }],
    ["unknown kind", { ...message, reviewDesk: "other" }],
    ["kind in capitals", { ...message, reviewDesk: message.reviewDesk?.toUpperCase() }],
  ]
}

const contracts: readonly Contract[] = [
  { name: "request", guard: (value) => isCaptureRequest(value), decode: Schema.decodeUnknownOption(captureRequest), own: requests, other: replies },
  { name: "reply", guard: (value) => isCaptureReply(value), decode: Schema.decodeUnknownOption(captureReply), own: replies, other: requests },
]

for (const { name, guard, decode, own, other } of contracts) {
  describe(`capture ${name} guard`, () => {
    const agrees = (cases: readonly Case[], expected: boolean) => {
      for (const [title, value] of cases) {
        expect(guard(value), title).toBe(expected)
        expect(Option.isSome(decode(value)), title).toBe(expected)
      }
    }

    it("accepts what the schema accepts", () => {
      for (const message of own) agrees(accepted(message), true)
    })

    it("refuses every violated condition as the schema does", () => {
      agrees(nonObjects, false)
      agrees(other.map((message): Case => [`${String(message.reviewDesk)} of the other direction`, message]), false)
      for (const message of own) agrees(violations(message), false)
    })
  })
}

describe("capture reply picture", () => {
  it("must be a PNG data URL", () => {
    for (const wrong of ["", "data:image/jpeg;base64,AAAA", "data:image/png,AAAA", ` ${dataUrl}`, dataUrl.toUpperCase()]) {
      const value = { reviewDesk: "captured", id: "captured-1", dataUrl: wrong }
      expect(isCaptureReply(value), wrong).toBe(false)
      expect(Option.isSome(Schema.decodeUnknownOption(captureReply)(value)), wrong).toBe(false)
    }
  })
})

describe("exact text fields", () => {
  it("accepts a plain object with exactly the named text fields", () => {
    const bare = { first: "a" }
    Reflect.setPrototypeOf(bare, null)
    expect(hasExactStringFields({ first: "a" }, "first")).toBe(true)
    expect(hasExactStringFields({ second: "", first: "a" }, "first", "second")).toBe(true)
    expect(hasExactStringFields(bare, "first")).toBe(true)
    expect(hasExactStringFields({})).toBe(true)
  })

  it("refuses every other value", () => {
    const hidden = { first: "a" }
    Object.defineProperty(hidden, "extra", { value: "x", enumerable: false })
    for (const [title, value] of [
      ...nonObjects, ["missing", { second: "a" }], ["extra", { first: "a", second: "b" }], ["extra hidden", hidden],
      ["number", { first: 1 }], ["null field", { first: null }], ["undefined field", { first: undefined }],
      ["inherited", Object.create({ first: "a" })], ["symbol key", { [Symbol("first")]: "a" }],
      ["array", Object.assign([], { first: "a" })],
    ] satisfies readonly Case[]) expect(hasExactStringFields(value, "first"), title).toBe(false)
  })
})
