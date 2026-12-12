import { PassThrough } from "node:stream"
import { expect, test } from "vitest"
import { debugPipe } from "./debug-pipe.ts"

test("writes JSON with a NUL delimiter", () => {
  const writer = new PassThrough()
  const send = debugPipe(writer, new PassThrough())
  void send("Extensions.loadUnpacked", { path: "/extension" })
  expect(writer.read().toString()).toBe(
    '{"id":1,"method":"Extensions.loadUnpacked","params":{"path":"/extension"}}\0'
  )
})

test("matches fragmented and combined replies by their ID", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader)
  const first = send("First", {})
  const second = send("Second", {})
  const replies = Buffer.from(
    '{"id":2,"result":"ár"}\0{"method":"event"}\0{"id":1,"result":"first"}\0'
  )
  const split = replies.indexOf(Buffer.from("á")) + 1
  reader.write(replies.subarray(0, split))
  reader.write(replies.subarray(split))
  await expect(first).resolves.toBe("first")
  await expect(second).resolves.toBe("ár")
})

test("rejects a command with Chrome's error message", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader)
  const reply = send("Target.createTarget", {})
  reader.write('{"id":1,"error":{"message":"Target failed"}}\0')
  await expect(reply).rejects.toThrow("Target failed")
})

test("rejects an outstanding command when the pipe sends invalid JSON", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader)
  const reply = send("Target.createTarget", {})
  const rejection = expect(reply).rejects.toThrow(
    new Error("Invalid Chrome debugging reply")
  )
  reader.write('not JSON\0{"id":1,"result":{}}\0')
  await rejection
})

test("rejects outstanding and subsequent commands after the pipe ends", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader)
  const reply = send("Target.createTarget", {})
  reader.end()
  await expect(reply).rejects.toThrow("Chrome closed the debugging pipe")
  await expect(send("Next", {})).rejects.toThrow(
    "Chrome closed the debugging pipe"
  )
})
