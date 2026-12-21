import type { FeatureRegistration } from "../../../../apps/mcp/src/stdio/entry.ts"

export function hasRegistration(module: unknown): module is { register: FeatureRegistration } {
  return typeof module === "object" && module !== null && "register" in module && typeof module.register === "function"
}
