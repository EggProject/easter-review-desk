import { Client, type Pool } from "pg"

// Better Auth's adapter does not take Kysely's query cancellation options.
// Use a separate connection so cancellation still works with a full pool.
// The target stays checked out until the cancellation has finished.
async function cancelStatement(pool: Pool, processId: number) {
  const client = new Client(pool.options)
  // pg also emits connection failures outside the query promise. The
  // original request signal still requires rollback before commit.
  client.on("error", () => undefined)
  try {
    await client.connect()
    await client.query("SELECT pg_cancel_backend($1)", [processId])
  } finally {
    await client.end()
  }
}

export async function writeUser<T>(
  signal: AbortSignal, pool: Pool | undefined, processId: number, update: () => Promise<T>,
) {
  signal.throwIfAborted()
  let cancellation: Promise<void> | undefined
  const cancel = () => {
    if (!pool) return
    // Even when the control connection fails, the abort check before
    // COMMIT will roll back the completed statement.
    cancellation = cancelStatement(pool, processId).catch(() => undefined)
  }
  signal.addEventListener("abort", cancel, { once: true })
  try {
    return await update()
  } finally {
    signal.removeEventListener("abort", cancel)
    if (cancellation) await cancellation
  }
}
