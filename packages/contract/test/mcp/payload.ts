import { expect } from "@effect/vitest"
import { DateTime, Option, Predicate, Result, Schema, SchemaIssue } from "effect"
import { mcpParseOptions } from "@easter-review-desk/mcp-contract/mcp-contract"
import { scalarPatterns, type Shape } from "./matrix.ts"

export type Path = ReadonlyArray<string | number>
type Mutation = { path: Path; value?: unknown }

export function roundTrip<S extends Schema.Codec<unknown, unknown>>(schema: S, input: unknown, context: string): S["Type"] {
  const decoded = Schema.decodeUnknownSync(schema, mcpParseOptions)(input)
  expect(decoded, context).toStrictEqual(input)
  expect(Schema.encodeUnknownSync(schema, mcpParseOptions)(decoded), context).toStrictEqual(input)
  return decoded
}

const formatter = SchemaIssue.makeFormatterStandardSchemaV1()
export function rejectsAt(schema: Schema.Codec<unknown, unknown>, input: unknown, path: Path, context: string) {
  const result = Schema.decodeUnknownResult(schema, mcpParseOptions)(input)
  if (Result.isSuccess(result)) throw new Error(`${context} unexpectedly accepted ${JSON.stringify(input)}`)
  expect(formatter(result.failure.issue).issues.map((issue) => issue.path), context).toContainEqual(path)
}

function scalarMatches(name: string, value: unknown): boolean {
  switch (name) {
    case "json": return true
    case "null": return value === null
    case "timestamp": {
      if (typeof value !== "string" || !scalarPatterns.timestamp.test(value)) return false
      const date = value.slice(0, 10)
      return Option.isSome(DateTime.make(value)) &&
        DateTime.formatIsoDateUtc(DateTime.makeUnsafe(`${date}T00:00:00Z`)) === date
    }
    case "archivePath": return typeof value === "string" && scalarPatterns.archivePath.test(value)
    case "nonEmptyString": return typeof value === "string" && value.length > 0
    case "string": return typeof value === "string"
    case "localPath": return typeof value === "string" && !value.toLowerCase().endsWith(".zip")
    case "number": return typeof value === "number"
    case "integer": return typeof value === "number" && Number.isInteger(value)
    case "finite": return typeof value === "number" && Number.isFinite(value)
    case "fraction": return typeof value === "number" && value >= 0 && value <= 1
    case "boolean": return typeof value === "boolean"
    default: throw new Error(`Unknown golden scalar ${name}`)
  }
}

function fieldsAt(shape: Shape, value: unknown, path: Path): ReadonlyArray<Mutation> | undefined {
  switch (shape.kind) {
    case "literal": return shape.value === value ? [] : undefined
    case "scalar": return scalarMatches(shape.name, value) ? [] : undefined
    case "union":
      for (const branch of shape.members) {
        const mutations = fieldsAt(branch, value, path)
        if (mutations !== undefined) return mutations
      }
      return undefined
    case "array": {
      if (!Array.isArray(value)) return undefined
      const items: ReadonlyArray<unknown> = value
      if (shape.elements.some((entry, index) => !entry.optional && index >= items.length)) return undefined
      if (shape.rest === undefined && items.length > shape.elements.length) return undefined
      const mutations: Array<Mutation> = []
      for (const [index, item] of items.entries()) {
        const element = shape.elements[index]?.shape ?? shape.rest
        if (element === undefined) return undefined
        const itemPath = [...path, index]
        const nested = fieldsAt(element, item, itemPath)
        if (nested === undefined) return undefined
        mutations.push({ path: itemPath, value: typeof item === "number" ? String(item) : 42 }, ...nested)
      }
      return mutations
    }
    case "object": {
      if (!Predicate.isObject(value) || Object.keys(value).some((key) => !shape.fields.some((field) => field.key === key))) return undefined
      const mutations: Array<Mutation> = []
      for (const field of shape.fields) {
        const fieldPath = [...path, field.key]
        if (!Object.hasOwn(value, field.key)) {
          if (!field.optional) return undefined
          continue
        }
        const fieldValue = value[field.key]
        const nested = fieldsAt(field.shape, fieldValue, fieldPath)
        if (nested === undefined) return undefined
        if (!field.optional) mutations.push({ path: fieldPath })
        if (field.shape.kind !== "scalar" || field.shape.name !== "json") {
          const value = typeof fieldValue === "number" ? String(fieldValue) : 42
          const wrongType = fieldsAt(field.shape, value, fieldPath) === undefined ? value : {}
          mutations.push({ path: fieldPath, value: wrongType })
        }
        mutations.push(...nested)
      }
      return mutations
    }
  }
}

export function mutationsOf(shape: Shape, value: unknown, context: string) {
  const mutations = fieldsAt(shape, value, [])
  if (mutations === undefined) throw new Error(`${context} does not match the independent matrix`)
  // Removing a key can leave another valid branch, such as a region without an HTML anchor.
  return mutations.filter(({ path, value: replacement }) => fieldsAt(shape, alter(value, path, replacement), []) === undefined)
}

export function alter(value: unknown, path: Path, replacement?: unknown): unknown {
  const [head, ...tail] = path
  if (head === undefined) return replacement
  if (Array.isArray(value) && typeof head === "number") {
    const items: ReadonlyArray<unknown> = value
    const array = [...items]
    array[head] = alter(array[head], tail, replacement)
    return array
  }
  if (!Predicate.isObject(value) || typeof head !== "string") throw new Error(`Invalid fixture path ${JSON.stringify(path)}`)
  if (tail.length === 0 && replacement === undefined) return Object.fromEntries(Object.entries(value).filter(([key]) => key !== head))
  return { ...value, [head]: alter(value[head], tail, replacement) }
}
