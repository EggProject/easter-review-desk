import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerDecisionsSearch } from "../../../src/tools/decisions-search/register.ts"

export const register: FeatureRegistration = (server, request) => {
  registerDecisionsSearch(server, request)
}
