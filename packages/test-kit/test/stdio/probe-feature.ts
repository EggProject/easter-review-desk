import type { FeatureRegistration } from "../../../../apps/mcp/src/stdio/entry.ts"

export const register: FeatureRegistration = (server) => {
  server.registerTool("bundle_probe", {}, () => ({ content: [{ type: "text", text: "bundled feature" }] }))
}
