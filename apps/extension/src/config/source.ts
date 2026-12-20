import tsconfig from "../../tsconfig.json" with { type: "json" }

// WXT maps @ to srcDir. Resolve the same TypeScript wildcard for Vitest.
const [target] = tsconfig.compilerOptions.paths["@/*"]
if (!target?.endsWith("/*")) throw new Error("Missing extension source alias")
export const sourceDirectory = target.slice(0, -2)
