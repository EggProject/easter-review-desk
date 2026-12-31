import { contractConfig } from "@easter-review-desk/domain-schemas/config"
import { generateOpenApi } from "@easter-review-desk/http-contract/openapi/generate"

export function writeDocument(entry: URL) {
  return generateOpenApi(new URL(contractConfig.openApiOutput, entry))
}

if (import.meta.main) await writeDocument(new URL(import.meta.url))
