import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import { deskFetch } from "@easter-review-desk/browser-harness/browser/login"
import type { databaseConnection } from "./engine.ts"

// Keep the application transaction open while both HTML requests use the same PostgreSQL database.
export async function checkConcurrentSession(
  folder: string, database: ReturnType<typeof databaseConnection>, origin: string, html: string,
) {
  const server = fileURLToPath(new URL("../../../../apps/server/", import.meta.url))
  const reader = spawn("bun", ["run", "test:concurrent-session", "--data-dir", folder,
    "--postgres-host", database.host, "--postgres-database", database.database,
    "--postgres-user", database.user, "--postgres-password-file", database.passwordFile,
  ], { cwd: server, stdio: ["pipe", "pipe", "inherit"] })
  const finished = once(reader, "close")
  const replies = createInterface({ input: reader.stdout })
  try {
    expect((await replies[Symbol.asyncIterator]().next()).value).toBe("reading")
    const ticket = await deskFetch(new URL("/api/html-ticket", origin), { method: "POST", headers: { origin } })
    expect(ticket.status).toBe(200)
    const body = await ticket.text()
    expect(body).not.toBe("")
    const redeemed = await fetch(new URL("/html/.session", html), { method: "POST", headers: { origin }, body })
    expect(redeemed.status).toBe(204)
  } finally {
    reader.stdin.end()
    replies.close()
    expect(await finished).toEqual([0, null])
  }
}
