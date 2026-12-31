import { rename, unlink, writeFile } from "node:fs/promises"
import { OpenApi } from "effect/http-api"
import { ReviewDeskApi } from "../http/api.ts"
import { serializeOpenApi } from "./serialize.ts"

export async function generateOpenApi(output: URL) {
  const temporary = new URL(`./.openapi-${crypto.randomUUID()}.tmp`, output)
  await writeFile(temporary, serializeOpenApi(OpenApi.fromApi(ReviewDeskApi)), { flag: "wx" })
  try {
    await rename(temporary, output)
  } catch (error) {
    await unlink(temporary)
    throw error
  }
}
