import { expect, it } from "@effect/vitest"
import { execFileSync } from "node:child_process"
import { join } from "node:path"
import { workspaceRoot } from "../src/planner-tests.ts"

// The adapter is the workspace with both public entry points installed.
function inspectOpenApi(script: string): unknown {
  const output = execFileSync("bun", ["-e", script], {
    cwd: join(workspaceRoot, "vendor/hyper-effect"),
    encoding: "utf8",
  })
  return JSON.parse(output)
}

it("limits lookups in both Hyper path and method tables to the declared routes", () => {
  const reports = inspectOpenApi(`
import { toOpenAPI } from "@hyper/core"
import { generate } from "@hyper/openapi"

const routes = [
  { path: "/reviews/:id", method: "GET", meta: { name: "readReview" } },
  { path: "/reviews/:id", method: "PUT", meta: { name: "updateReview" } },
  { path: "/internal", method: "GET", meta: { internal: true } },
]
const documents = [toOpenAPI(routes), generate({ routeList: routes })]
console.log(JSON.stringify(documents.map(({ paths }) => {
  const methods = paths["/reviews/{id}"]
  return {
    routes: Object.keys(paths),
    operations: Object.values(methods).map(operation => operation.operationId),
    methods: Object.keys(methods),
    inheritedPath: "toString" in paths,
    inheritedMethod: "constructor" in methods,
  }
})))
`)
  const expected = {
    routes: ["/reviews/{id}"],
    operations: ["readReview", "updateReview"],
    methods: ["get", "put"],
    inheritedPath: false,
    inheritedMethod: false,
  }
  expect(reports).toEqual([expected, expected])
})

it("trims only the ends of component names and resolves colliding and empty names", () => {
  const schemas = inspectOpenApi(`
import { generate } from "@hyper/openapi"

const definitions = {
  "__A.0--B x___": { type: "string" },
  "A.0--B_x": { type: "integer" },
  "___": { type: "boolean" },
  ["_".repeat(256) + "Review__Id" + "_".repeat(256)]: { type: "number" },
}
const routes = [{ path: "/reviews", method: "GET", meta: {}, responses: {
  200: { $defs: definitions, $ref: "#/$defs/A.0--B_x" },
} }]
const converter = { name: "plain", canHandle: () => true, toJsonSchema: schema => schema }
const document = generate({ routeList: routes }, { converters: [converter] })
console.log(JSON.stringify({
  schemas: document.components.schemas,
  response: document.paths["/reviews"].get.responses["200"].content["application/json"].schema,
}))
`)
  expect(schemas).toEqual({
    schemas: {
      "A.0--B_x": { type: "string" },
      "A.0--B_x_2": { type: "integer" },
      Schema: { type: "boolean" },
      Review__Id: { type: "number" },
    },
    response: { $ref: "#/components/schemas/A.0--B_x_2" },
  })
})
