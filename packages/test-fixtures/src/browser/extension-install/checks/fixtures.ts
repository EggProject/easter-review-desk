type Role = "app" | "content" | "unrelated"

type Reporter = (role: Role, report: unknown) => void

export function startOrigins(start: (role: Role, report: Reporter) => { url: URL }) {
  const reported: Reporter = (role, report) => { console.log(JSON.stringify({ role, report })) }
  const app = start("app", reported)
  const content = start("content", reported)
  const unrelated = start("unrelated", reported)
  // The reader waits for these origins before it accepts reports from the probe.
  console.log(JSON.stringify({ origins: { app: app.url.origin, content: content.url.origin, unrelated: unrelated.url.origin } }))
}
