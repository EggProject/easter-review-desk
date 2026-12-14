import type { FeatureRegistration } from "../../src/stdio/entry.ts"

export const register: FeatureRegistration = (server, request) => {
  const sessionId = process.env.CLAUDE_CODE_SESSION_ID
  if (!sessionId) throw new Error("Expected CLAUDE_CODE_SESSION_ID")
  server.registerTool("fixture_identity", {}, async () => {
    const response = await request({
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId }),
    })
    if (!(response instanceof Response)) return { ...response, content: [...response.content] }
    return { content: [{ type: "text", text: await response.text() }] }
  })
}
