import { resolve } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { runServerCommand, type ServerConfig } from "../../src/runtime/config.ts"

it.live.each([
  { flags: [], host: "127.0.0.1", port: 3000 },
  { flags: ["--host=desk.example", "--port=0"], host: "desk.example", port: 0 },
  { flags: ["--host", "192.0.2.1", "--port", "1"], host: "192.0.2.1", port: 1 },
  { flags: ["--host=desk--preview.example"], host: "desk--preview.example", port: 3000 },
  { flags: ["--host=::1", "--port", "65535"], host: "::1", port: 65535 },
])("loads $host on port $port and resolves the folder", ({ flags, host, port }) =>
  Effect.gen(function* () {
    const calls: ServerConfig[] = []
    yield* runServerCommand(["--data-dir", "relative", ...flags], (config) => Effect.sync(() => { calls.push(config) }))
    expect(calls).toStrictEqual([{ host, port, dataFolder: resolve("relative") }])
  }))

it.live.each([
  { flag: "--port=-1" }, { flag: "--port=65536" }, { flag: "--port=1.5" }, { flag: "--port=abc" },
  { flag: `--host=${"a".repeat(64)}.example` },
  { flag: "--host=" }, { flag: "--host=bad/host" },
])("reports a schema failure for $flag", ({ flag }) =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runServerCommand(["--data-dir", "relative", flag], () => Effect.void))
    expect(error).toMatchObject({ _tag: "SchemaError" })
  }))

it.live.each([{ folder: "" }, { folder: " " }, { folder: "a\0b" }])("rejects an invalid folder at the schema boundary", ({ folder }) =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runServerCommand([`--data-dir=${folder}`], () => Effect.void))
    expect(error).toMatchObject({ _tag: "SchemaError" })
  }))

it.live.each([
  { flags: [] }, { flags: ["--data-dir"] }, { flags: ["--data-dir", "relative", "--port"] },
  { flags: ["--data-dir", "relative", "--host"] }, { flags: ["--data-dir", "relative", "--unknown"] },
  { flags: ["--data-dir", "relative", "unexpected"] },
  { flags: ["--data-dir", "relative", "--port", "1", "--port=1"] },
])("reports a CLI parsing failure for $flags", ({ flags }) =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runServerCommand(flags, () => Effect.void))
    expect(error).toMatchObject({ _tag: "ShowHelp" })
  }))

const published = ["--desk-origin=https://desk.tail.ts.net", "--html-origin=http://html.example:8080", `--extension-id=${"a".repeat(32)}`]

it.live("keeps the published origins independent of the listener port", () => Effect.gen(function* () {
  yield* runServerCommand(["--data-dir=.", "--port=0", ...published], (config) => Effect.sync(() => {
    expect(config).toStrictEqual({
      host: "127.0.0.1", port: 0, dataFolder: resolve("."), extensionId: "a".repeat(32),
      deskOrigin: "https://desk.tail.ts.net", htmlOrigin: "http://html.example:8080",
    })
  }))
}))

it.live.each([
  ...published.map((flag) => [flag, flag]),
  ["--extension-id=short"], [`--extension-id=${"q".repeat(32)}`],
  ["--desk-origin=https://desk", "--html-origin=https://desk"],
  ...["null", "https://*.example", "http://0.0.0.0", "http://[::]", "https://desk:0", "https://desk:65536",
    "file:///desk", "https://user@desk", "https://desk/", "https://desk?x", "https://desk#x",
  ].map((value) => [`--desk-origin=${value}`]),
].map((flags) => ({ flags })))("rejects $flags before serving", ({ flags }) => Effect.gen(function* () {
  yield* Effect.flip(runServerCommand(["--data-dir=.", ...flags], () => Effect.void))
}))
