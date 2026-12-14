import type { FeatureRegistration } from "../../../src/stdio/entry.ts"
import { registerDecisionsSearch } from "../../../src/tools/decisions-search/register.ts"

export const register: FeatureRegistration = (server) => {
  registerDecisionsSearch(server, process.argv.slice(2))
}
