import { writeFile } from "node:fs/promises"
import { OpenApi } from "effect/http-api"
import { ReviewDeskApi } from "../http/api.ts"
import { serializeOpenApi } from "./serialize.ts"

await writeFile(new URL("../../openapi.json", import.meta.url), serializeOpenApi(OpenApi.fromApi(ReviewDeskApi)))
