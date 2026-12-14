import { PassThrough } from "node:stream"
import { expect, it } from "@effect/vitest"
import { debugPipe } from "../../../src/window/launch/debug-pipe.ts"

it("writes JSON with a NUL delimiter", () => {
  const writer = new PassThrough()
  const written: string[] = []
  writer.setEncoding("utf8")
  writer.on("data", (chunk: string) => {
    written.push(chunk)
  })
  const send = debugPipe(writer, new PassThrough(), () => {})
  void send("Extensions.loadUnpacked", { path: "/extension" })
  expect(written.join("")).toBe(
    '{"id":1,"method":"Extensions.loadUnpacked","params":{"path":"/extension"}}\0',
  )
})

it("matches fragmented and combined replies by their ID", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader, () => {})
  const first = send("First", {})
  const second = send("Second", {})
  const replies = Buffer.from(
    '{"id":2,"result":"ár"}\0{"method":"event"}\0{"id":1,"result":"first"}\0',
  )
  const split = replies.indexOf(Buffer.from("á")) + 1
  reader.write(replies.subarray(0, split))
  reader.write(replies.subarray(split))
  await expect(first).resolves.toBe("first")
  await expect(second).resolves.toBe("ár")
})

it("rejects a command with Chrome's error message", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader, () => {})
  const reply = send("Target.createTarget", {})
  const rejection = expect(reply).rejects.toThrow(
    new Error("Target.createTarget: Target failed"),
  )
  reader.write('{"id":1,"error":{"message":"Target failed"}}\0')
  await rejection
})

it("rejects an outstanding command when the pipe sends invalid JSON", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader, () => {})
  const reply = send("Target.createTarget", {})
  const rejection = expect(reply).rejects.toThrow(
    new Error("Invalid Chrome debugging reply"),
  )
  reader.write('not JSON\0{"id":1,"result":{}}\0')
  await rejection
})

it("rejects outstanding and subsequent commands after the pipe closes", async () => {
  const reader = new PassThrough()
  const send = debugPipe(new PassThrough(), reader, () => {})
  const reply = send("Target.createTarget", {})
  const rejection = expect(reply).rejects.toThrow(
    new Error("Chrome closed the debugging pipe"),
  )
  reader.end()
  await rejection
  await expect(send("Next", {})).rejects.toThrow(
    new Error("Chrome closed the debugging pipe"),
  )
})
