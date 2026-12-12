import type { Readable, Writable } from "node:stream"

type Reply = { id?: number; error?: { message: string }; result?: unknown }
type Pending = { resolve(value: unknown): void; reject(error: Error): void }

export function debugPipe(writer: Writable, reader: Readable) {
  const pending = new Map<number, Pending>()
  let nextId = 0
  let buffer = ""
  let failure: Error | undefined

  function fail(error: Error) {
    failure ??= error
    for (const { reject } of pending.values()) reject(failure)
    pending.clear()
  }

  function receive(message: string) {
    try {
      const { id, error, result } = JSON.parse(message) as Reply
      if (id === undefined) return
      const request = pending.get(id)
      pending.delete(id)
      if (error) {
        request?.reject(new Error(error.message))
        return
      }
      request?.resolve(result)
    } catch (error) {
      fail(new Error("Invalid Chrome debugging reply", { cause: error }))
    }
  }

  reader.setEncoding("utf8")
  reader.on("data", (chunk: string) => {
    buffer += chunk
    let end = buffer.indexOf("\0")
    while (end !== -1) {
      receive(buffer.slice(0, end))
      buffer = buffer.slice(end + 1)
      end = buffer.indexOf("\0")
    }
  })
  reader.on("error", fail)
  writer.on("error", fail)
  reader.on("end", () => fail(new Error("Chrome closed the debugging pipe")))

  return function send(method: string, params: Record<string, string>) {
    if (failure) return Promise.reject(failure)
    const id = ++nextId
    return new Promise<unknown>((resolve, reject) => {
      pending.set(id, { resolve, reject })
      writer.write(`${JSON.stringify({ id, method, params })}\0`)
    })
  }
}
