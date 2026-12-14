import { expect, it } from "@effect/vitest"
import { Effect, type Schema, SchemaAST } from "effect"
import { ProtocolError, ToolError } from "../../src/mcp/errors.ts"
import { TasksCancelResponse, TasksGetResponse } from "../../src/mcp/tasks.ts"
import { tools } from "../../src/mcp/tools.ts"
import matrix from "./matrix.json" with { type: "json" }
import { assertDeclaration, shapeOf } from "./matrix.ts"
import { alter, mutationsOf, rejectsAt, roundTrip } from "./payload.ts"
import samples from "./tools.json" with { type: "json" }

it.effect("declares exactly nine tools and every required and optional wire key", () => Effect.sync(() => {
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

const isToolName = (name: string): name is keyof typeof tools => Object.hasOwn(tools, name)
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

for (const error of samples.errors) {
  it.effect(`${error.tool} preserves the tool error for ${error.reason}`, () => Effect.sync(() => {
    if (!isToolName(error.tool)) throw new Error(`Unknown tool ${error.tool}`)
    const schema = tools[error.tool].error
    roundTrip(schema, error.response, error.source)
    assertRequiredAndTypes(schema, "toolError", error.response, error.source)
    rejectsAt(ProtocolError, error.response, ["error"], error.source)
  }))
}

it.effect("publishes the local file size, shared ZIP, HTML and relative member rules", () => Effect.sync(() => {
  const { description } = tools.review_send
  expect(SchemaAST.resolveDescription(tools.review_send.input.ast)).toBe(description)
  expect(description).toEqual(expect.stringContaining("readable local file path for one file of at most 2 MB (2,000,000 bytes)"))
  expect(description).toEqual(expect.stringContaining("one ZIP for larger files or multiple files"))
  expect(description).toEqual(expect.stringContaining("HTML mockups and prototypes always use a ZIP"))
  expect(description).toEqual(expect.stringContaining("archive-relative paths in the call"))
}))

it.effect("distinguishes protocol errors and tool errors from successful results", () => Effect.sync(() => {
  const response = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error", data: { detail: "Malformed JSON" } } }
  roundTrip(ProtocolError, response, "parse error")
  rejectsAt(ToolError, response, ["isError"], "parse error")
  rejectsAt(tools.desk_open.result, { content: [], isError: true }, ["isError"], "acknowledgment")
}))
