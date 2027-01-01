// Stop waiting for unfinished request bodies without cancelling a write
// whose complete input is already being committed. Pull only after access
// checks have let the handler read the original body.
function incoming(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      reader ??= body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>(), { signal }).getReader()
      const part = await reader.read()
      if (part.done) controller.close()
      else controller.enqueue(part.value)
    },
    cancel: (reason: unknown) => reader ? reader.cancel(reason) : body.cancel(reason),
  }, { highWaterMark: 0 })
}

export function stopIncompleteBodyOnShutdown(request: Request, stopping: AbortSignal) {
  if (request.method === "GET" || request.method === "HEAD" || request.body === null) return request
  return new Request(request, { body: incoming(request.body, AbortSignal.any([request.signal, stopping])) })
}
