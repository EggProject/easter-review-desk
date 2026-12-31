import { mkdtempDisposable, rename, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { OpenApi } from "effect/http-api"
import { ReviewDeskApi } from "../http/api.ts"
import { serializeOpenApi } from "./serialize.ts"

export async function generateOpenApi(output: URL) {
  await using directory = await mkdtempDisposable(new URL("./.openapi-", output))
  const temporary = join(directory.path, "openapi.json")
  await writeFile(temporary, serializeOpenApi(OpenApi.fromApi(ReviewDeskApi)), { flag: "wx" })
  await rename(temporary, output)
}
