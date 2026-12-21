import { expect } from "@effect/vitest"
import { Predicate, Schema, SchemaAST } from "effect"
import golden from "./matrix.json" with { type: "json" }

type Field = { readonly shape: string; readonly source: string }
type Definition = ReadonlyArray<string> | Readonly<Record<string, Field>>
const definitions: Readonly<Record<string, Definition>> = golden.definitions
const sourceExcerpts: Readonly<Record<string, string>> = golden.sourceExcerpts

export const scalarPatterns = {
  timestamp: /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/,
  archivePath: /^(?![A-Za-z]:|\/)(?!.*(?:^|\/)\.\.(?:\/|$))[^\\\u0000]+$/,
}

type Shape =
  | { kind: "scalar"; name: string }
  | { kind: "literal"; value: string | number | boolean }
  | { kind: "array"; elements: ReadonlyArray<{ shape: Shape; optional: boolean }>; rest?: Shape }
  | { kind: "union"; members: ReadonlyArray<Shape> }
  | { kind: "object"; fields: ReadonlyArray<{ key: string; optional: boolean; source: string; shape: Shape }> }

const optional = (name: string) => name.endsWith("?")
const required = (name: string) => optional(name) ? name.slice(0, -1) : name
const definition = (name: string) => Object.hasOwn(definitions, name) ? definitions[name] : undefined
export const isUnion = (value: Definition): value is ReadonlyArray<string> => Array.isArray(value)

export function shapeOf(name: string): Shape {
  if (name.startsWith("=")) {
    const literal = name.slice(1)
    return { kind: "literal", value: literal === "true" ? true : literal === "30000" ? 30000 : literal }
  }
  if (name.endsWith("[]")) {
    return { kind: "array", elements: [], rest: shapeOf(name.slice(0, -2)) }
  }
  if (name.startsWith("[")) {
    const items = name.slice(1, -1).split(",")
    const rest = items.find((item) => item.startsWith("..."))
    const elements = items.filter((item) => item !== rest).map((item) => ({
      optional: optional(item), shape: shapeOf(required(item)),
    }))
    return { kind: "array", elements, ...(rest === undefined ? {} : { rest: shapeOf(rest.slice(3)) }) }
  }
  const found = definition(name)
  if (found === undefined) return { kind: "scalar", name }
  if (isUnion(found)) return { kind: "union", members: found.map(shapeOf) }
  return {
    kind: "object",
    fields: Object.entries(found).map(([key, field]) => ({
      key: required(key), optional: optional(key), source: field.source, shape: shapeOf(field.shape),
    })),
  }
}

function assertNumber(ast: SchemaAST.Number, name: string, context: string) {
  const checks = ast.checks?.flatMap((check) => check.annotations?.representation?.id ?? []) ?? []
  if (name === "integer") {
    expect(checks, context).toContain("effect/schema/isInt")
  } else if (name === "finite" || name === "fraction") {
    expect(checks, context).toContain("effect/schema/isFinite")
    if (name === "fraction") {
      expect(ast.checks?.map((check) => check.annotations?.representation?.payload), context).toContainEqual(
        expect.objectContaining({ minimum: 0, maximum: 1 }),
      )
    }
  }
}

function assertString(ast: SchemaAST.String, name: string, context: string) {
  const checks = ast.checks?.map((check) => check.annotations?.representation) ?? []
  if (name === "timestamp" || name === "archivePath") {
    const { source, flags } = scalarPatterns[name]
    expect(checks, context).toContainEqual({ id: "effect/schema/isPattern", payload: { source, flags } })
  } else if (name === "nonEmptyString") {
    expect(checks, context).toContainEqual({ id: "effect/schema/isMinLength", payload: { minLength: 1 } })
  } else if (name === "localPath") {
    const accepts = Schema.is(Schema.make<Schema.String>(ast))
    expect(accepts("/tmp/media.png"), context).toBe(true)
    expect(accepts("/tmp/media.ZIP"), context).toBe(false)
  }
}

export function assertDeclaration(ast: SchemaAST.AST, shape: Shape, context: string): void {
  if (shape.kind === "literal" && ast._tag === "Union" && ast.types.length === 1 && ast.types[0] !== undefined) {
    assertDeclaration(ast.types[0], shape, context)
    return
  }
  switch (shape.kind) {
    case "literal":
      expect(ast._tag === "Literal" ? ast.literal : ast._tag, context).toStrictEqual(shape.value)
      return
    case "scalar": {
      if (shape.name === "json") {
        expect(ast._tag, context).toBe("Declaration")
        const representation = ast.annotations?.representation
        expect(Predicate.hasProperty(representation, "id") && representation.id, context).toBe("effect/schema/Json")
        return
      }
      const tags: Readonly<Record<string, string>> = {
        number: "Number", integer: "Number", finite: "Number", fraction: "Number",
        string: "String", nonEmptyString: "String", timestamp: "String", archivePath: "String", localPath: "String",
        boolean: "Boolean", null: "Null",
      }
      expect(ast._tag, context).toBe(tags[shape.name])
      if (ast._tag === "Number") assertNumber(ast, shape.name, context)
      if (ast._tag === "String") assertString(ast, shape.name, context)
      return
    }
    case "union":
      if (ast._tag !== "Union") throw new Error(`${context} should declare a union, got ${ast._tag}`)
      expect(ast.types.length, context).toBe(shape.members.length)
      shape.members.forEach((member, index) => {
        const branch = ast.types[index]
        if (branch === undefined) throw new Error(`${context} is missing branch ${String(index)}`)
        assertDeclaration(branch, member, `${context} branch ${String(index)}`)
      })
      return
    case "array":
      if (ast._tag !== "Arrays") throw new Error(`${context} should declare an array, got ${ast._tag}`)
      expect(ast.elements.length, context).toBe(shape.elements.length)
      expect(ast.rest.length, context).toBe(shape.rest ? 1 : 0)
      shape.elements.forEach((element, index) => {
        const entry = ast.elements[index]
        const path = `${context}[${String(index)}]`
        if (entry === undefined) throw new Error(`${path} is missing`)
        expect(SchemaAST.isOptional(entry), `${path} optional`).toBe(element.optional)
        assertDeclaration(entry, element.shape, path)
      })
      if (shape.rest !== undefined && ast.rest[0] !== undefined) assertDeclaration(ast.rest[0], shape.rest, `${context}[]`)
      return
    case "object":
      if (ast._tag !== "Objects") throw new Error(`${context} should declare an object, got ${ast._tag}`)
      expect(ast.indexSignatures, `${context} arbitrary keys`).toHaveLength(0)
      expect(ast.propertySignatures.map((field) => String(field.name)).sort(), `${context} keys`).toEqual(
        shape.fields.map((field) => field.key).sort(),
      )
      for (const field of shape.fields) {
        const path = `${context}.${field.key}`
        expect(sourceExcerpts[field.source], `${path} source excerpt at ${field.source}`).toBeTruthy()
        const declaration = ast.propertySignatures.find((candidate) => candidate.name === field.key)
        if (declaration === undefined) throw new Error(`${path} is missing, see ${field.source}`)
        expect(SchemaAST.isOptional(declaration.type), `${path} optional, see ${field.source}`).toBe(field.optional)
        assertDeclaration(declaration.type, field.shape, path)
      }
  }
}

export type { Shape }
