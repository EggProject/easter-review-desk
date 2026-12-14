import type { Readable, Writable } from "node:stream"

export function debugPipe(writer: Writable, reader: Readable, onEvent: (event: unknown) => void) {
  const pending = new Map<number, { method: string; resolve(value: unknown): void; reject(error: Error): void }>()
  let nextId = 0
  let buffer = ""
  let failure: Error | undefined

  function fail(error: Error) {
    failure ??= error
    for (const request of pending.values()) request.reject(failure)
    pending.clear()
  }

  function receive(message: string) {
    const reply: unknown = JSON.parse(message)
    if (typeof reply !== "object" || reply === null || !("id" in reply) || typeof reply.id !== "number") {
      onEvent(reply)
      return
    }
    const request = pending.get(reply.id)
    pending.delete(reply.id)
    if ("error" in reply) {
      const error = reply.error
      const detail = typeof error === "object" && error !== null && "message" in error && typeof error.message === "string"
        ? error.message
        : "Invalid Chrome debugging error"
      request?.reject(new Error(`${request.method}: ${detail}`))
    } else {
      request?.resolve("result" in reply ? reply.result : undefined)
    }
  }

  reader.setEncoding("utf8")
  reader.on("data", (chunk: string) => {
    buffer += chunk
    let end = buffer.indexOf("\0")
    try {
      while (end !== -1) {
        receive(buffer.slice(0, end))
        buffer = buffer.slice(end + 1)
        end = buffer.indexOf("\0")
      }
    } catch (cause) {
      fail(new Error("Invalid Chrome debugging reply", { cause }))
    }
  })
  reader.on("error", fail)
  writer.on("error", fail)
  reader.on("close", () => { fail(new Error("Chrome closed the debugging pipe")) })

  return function send(method: string, params: Record<string, unknown> = {}, sessionId?: string) {
    if (failure) return Promise.reject(failure)
    const id = ++nextId
    return new Promise<unknown>((resolve, reject) => {
      pending.set(id, { method, resolve, reject })
      writer.write(`${JSON.stringify({ id, method, params, sessionId })}\0`)
    })
  }
}
