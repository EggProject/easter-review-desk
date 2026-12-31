import { expect, it } from "@effect/vitest"
import { Effect, Predicate, Schema, SchemaAST } from "effect"
import { ProtocolError, ToolError } from "@easter-review-desk/mcp-contract/errors"
import { TasksCancelResponse, TasksGetResponse } from "@easter-review-desk/mcp-contract/tasks"
import { tools } from "@easter-review-desk/mcp-contract/mcp-contract"
import { ArchivePath } from "@easter-review-desk/mcp-contract/wire-values"
import matrix from "./matrix.json" with { type: "json" }
import { assertDeclaration, isUnion, shapeOf } from "./matrix.ts"
import operationRules from "./operation-rules.json" with { type: "json" }
import { alter, mutationsOf, rejectsAt, roundTrip } from "./payload.ts"
import samples from "./tools.json" with { type: "json" }

it.effect("declares exactly eight tools and every required and optional wire key", () => Effect.sync(() => {
  expect(Object.keys(tools)).toStrictEqual(Object.keys(matrix.tools))
  for (const name of toolNames) {
    const tool = tools[name]
    const [input, result, error] = matrix.tools[name]
    if (input === undefined || result === undefined || error === undefined) throw new Error(`Incomplete matrix for ${name}`)
    assertDeclaration(tool.input.ast, shapeOf(input), `${name} input`)
    assertDeclaration(tool.result.ast, shapeOf(result), `${name} result`)
    assertDeclaration(tool.error.ast, shapeOf(error), `${name} error`)
  }
  assertDeclaration(TasksGetResponse.ast, shapeOf(matrix.protocol.tasks_get), "tasks/get response")
  assertDeclaration(TasksCancelResponse.ast, shapeOf(matrix.protocol.tasks_cancel), "tasks/cancel response")
  assertDeclaration(ProtocolError.ast, shapeOf(matrix.protocol.error), "JSON-RPC error")
}))

it.effect("rejects malformed scalar values in the independent matrix", () => Effect.sync(() => {
  for (const [kind, value] of [
    ["timestamp", "2026-02-31T10:00:00Z"],
    ["archivePath", "../menu.png"],
    ["nonEmptyString", ""],
    ["integer", 390.5],
    ["finite", Infinity],
    ["fraction", 1.01],
  ] as const) {
    expect(() => mutationsOf(shapeOf(kind), value, kind)).toThrow(`${kind} does not match the independent matrix`)
  }
}))

export const isToolName = (name: string): name is keyof typeof tools => Object.hasOwn(tools, name)
const toolNames = Object.keys(tools).filter(isToolName)
const assertRequiredAndTypes = (schema: Schema.Codec<unknown, unknown>, expected: string, value: unknown, label: string) => {
  for (const mutation of mutationsOf(shapeOf(expected), value, label)) {
    const path = JSON.stringify(mutation.path)
    rejectsAt(schema, alter(value, mutation.path, mutation.value), mutation.path,
      `${label} ${mutation.value === undefined ? "missing" : "wrong type at"} ${path}`)
  }
}

for (const name of toolNames) {
  const tool = tools[name]
  const [input, result] = matrix.tools[name]
  if (input === undefined || result === undefined) throw new Error(`Incomplete matrix for ${name}`)
  for (const sample of samples.cases[name]) {
    it.effect(`${name} round trips ${sample.name}`, () => Effect.sync(() => {
      roundTrip(tool.input, sample.request, `${name} request`)
      roundTrip(tool.result, sample.response, `${name} response`)
    }))
    it.effect(`${name} reports malformed fields for ${sample.name}`, () => Effect.sync(() => {
      assertRequiredAndTypes(tool.input, input, sample.request, `${name} request`)
      assertRequiredAndTypes(tool.result, result, sample.response, `${name} result`)
    }))
  }
  it.effect(`${name} rejects its invalid request and preserves its protocol error`, () => Effect.sync(() => {
    const bad = samples.validationErrors[name]
    rejectsAt(tool.input, bad.request, bad.path, name)
    roundTrip(ProtocolError, bad.response, name)
    assertRequiredAndTypes(ProtocolError, matrix.protocol.error, bad.response, name)
  }))
}

const operationReferences: Readonly<Record<string, {
  excerpt: string
  tool: string
  reasons: readonly string[]
  published?: string
}>> = operationRules.rules

it("covers every cited failure once at the same revision as the wire matrix", () => {
  expect(operationRules.revision).toBe(matrix.planRevision)
  const citations = Object.entries(operationReferences).flatMap(([source, rule]) =>
    rule.reasons.map((reason) => [source, rule.tool, reason].join("/")))
  expect(samples.errors.map(({ source, tool, reason }) => [source, tool, reason].join("/")).sort()).toStrictEqual(citations.sort())
})

for (const error of samples.errors) {
  it.effect(`${error.tool} preserves the tool error for ${error.reason}`, () => Effect.sync(() => {
    if (!isToolName(error.tool)) throw new Error(`Unknown tool ${error.tool}`)
    const schema = tools[error.tool].error
    const rule = operationReferences[error.source]
    if (!rule?.excerpt.trim()) throw new Error(`Missing operation rule ${error.source}`)
    expect(rule.tool, error.source).toBe(error.tool)
    const response = roundTrip(schema, error.response, error.source)
    if (error.tool === "review_send") {
      if (!rule.published) throw new Error(`Missing upload description for ${error.source}`)
      expect(SchemaAST.resolveDescription(tools.review_send.input.ast), error.source).toContain(rule.published)
    }
    if (error.source === "tools-39") {
      const path = response.content[0].text.split(": ")[0]
      expect(path).toBeTruthy()
      expect(Schema.is(ArchivePath)(path), error.reason).toBe(false)
    }
    assertRequiredAndTypes(schema, "toolError", error.response, error.source)
    rejectsAt(ProtocolError, error.response, ["error"], error.source)
  }))
}

it.effect.each([
  { reason: "missing ZIP member", rule: "melyik név hiányzik a zipből" },
  { reason: "unreadable upload", rule: 'Z -->|nem| V(["Hiba az okkal.' },
  { reason: "large file requires ZIP", rule: "Hiba: zipben kell átadni." },
  { reason: "unknown correction review", rule: 'E -->|nem| Y(["Hiba az okkal"]' },
])("cites the review_send diagram rule for $reason", ({ reason, rule }) => Effect.sync(() => {
  const source = samples.errors.find((sample) => sample.tool === "review_send" && sample.reason === reason)?.source
  expect(source).toBeDefined()
  expect(operationReferences[source ?? ""]?.excerpt, source).toContain(rule)
}))

it.effect("publishes the upload and text quotation rules", () => Effect.sync(() => {
  const { description } = tools.review_send
  expect(SchemaAST.resolveDescription(tools.review_send.input.ast)).toBe(description)
  expect(description).toEqual(expect.stringContaining("readable local file path for one non-HTML file of at most 5 MB (5,000,000 bytes)"))
  expect(description).toEqual(expect.stringContaining("one ZIP for larger files or multiple files"))
  expect(description).toEqual(expect.stringContaining("HTML mockups and prototypes always use a ZIP"))
  expect(description).toEqual(expect.stringContaining("archive-relative paths in the call"))
  expect(description).toContain("A text mark selects the first occurrence of the quotation on the specified side.")
  expect(description).toContain("To mark a later occurrence, include enough surrounding text to make the quotation unique on that side.")
}))

it.effect("publishes exclusive option media and an optional complete current picture", () => Effect.sync(() => {
  const { schema } = Schema.toJsonSchemaDocument(tools.review_send.input, { onExcessProperty: "error" })
  const branches: ReadonlyArray<unknown> = Array.isArray(schema.anyOf) ? schema.anyOf : []
  const variant = branches.find((branch) => Predicate.hasProperty(branch, "properties") && Predicate.hasProperty(branch.properties, "current"))
  expect(variant).toMatchObject({
    required: ["title", "question", "options", "kind"],
    properties: {
      kind: { anyOf: [{ type: "string", enum: ["variants"] }] },
      options: { items: { allOf: [{ oneOf: [{ required: ["shot"] }, { required: ["bundle"] }] }] } },
      current: { required: ["src", "width", "commit"] },
    },
  })
}))

it.effect("distinguishes protocol errors and tool errors from successful results", () => Effect.sync(() => {
  const response = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error", data: { detail: "Malformed JSON" } } }
  roundTrip(ProtocolError, response, "parse error")
  rejectsAt(ToolError, response, ["isError"], "parse error")
}))

it("distinguishes matrix unions and declared tool names", () => {
  expect(isUnion([])).toBe(true)
  expect(isUnion(["a"])).toBe(true)
  expect(isUnion({})).toBe(false)
  for (const name of Object.keys(tools)) expect(isToolName(name)).toBe(true)
  expect(isToolName("toString")).toBe(false)
  expect(isToolName("")).toBe(false)
})
