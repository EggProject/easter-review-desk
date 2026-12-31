import { config as settings } from "../../src/config.ts"
import { resolve } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { runServerCommand, type ServerConfig } from "../../src/runtime/config.ts"

const postgres = ["--postgres-host=db.internal", "--postgres-database=desk", "--postgres-user=desk",
  "--postgres-password-file=/run/secrets/postgres-password"]
const database = {
  host: "db.internal", port: settings.database.postgres.port, database: "desk", user: "desk",
  passwordFile: "/run/secrets/postgres-password",
}

it.live.each([
  { flags: [], host: settings.listener.host, port: settings.listener.port },
  { flags: ["--host=desk.example", "--port=0"], host: "desk.example", port: 0 },
  { flags: ["--host", "192.0.2.1", "--port", "1"], host: "192.0.2.1", port: 1 },
  { flags: ["--host=desk--preview.example"], host: "desk--preview.example", port: settings.listener.port },
  { flags: ["--host=::1", "--port", "65535"], host: "::1", port: 65535 },
])("loads $host on port $port and resolves the folder", ({ flags, host, port }) =>
  Effect.gen(function* () {
    const calls: ServerConfig[] = []
    yield* runServerCommand([...postgres, "--data-dir", "relative", ...flags], (config) => Effect.sync(() => { calls.push(config) }))
    expect(calls).toStrictEqual([{ host, port, dataFolder: resolve("relative"), database }])
  }))

it.live.each([
  { flag: "--port=-1" }, { flag: "--port=65536" }, { flag: "--port=1.5" }, { flag: "--port=abc" },
  { flag: `--host=${"a".repeat(64)}.example` },
  { flag: "--host=" }, { flag: "--host=bad/host" },
])("reports a schema failure for $flag", ({ flag }) =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runServerCommand([...postgres, "--data-dir", "relative", flag], () => Effect.void))
    expect(error).toMatchObject({ _tag: "SchemaError" })
  }))

it.live.each([{ folder: "" }, { folder: " " }, { folder: "a\0b" }])("rejects an invalid folder at the schema boundary", ({ folder }) =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runServerCommand([...postgres, `--data-dir=${folder}`], () => Effect.void))
    expect(error).toMatchObject({ _tag: "SchemaError" })
  }))

it.live.each([
  { flags: [] }, { flags: ["--data-dir"] }, { flags: ["--data-dir", "relative", "--port"] },
  { flags: ["--data-dir", "relative", "--host"] }, { flags: ["--data-dir", "relative", "--unknown"] },
  { flags: ["--data-dir", "relative", "unexpected"] }, { flags: ["--data-dir=.", "--database=postgres"] },
  { flags: ["--data-dir", "relative", "--port", "1", "--port=1"] },
])("reports a CLI parsing failure for $flags", ({ flags }) =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runServerCommand([...postgres, ...flags], () => Effect.void))
    expect(error).toMatchObject({ _tag: "ShowHelp" })
  }))

const published = ["--desk-origin=https://desk.tail.ts.net", "--html-origin=http://html.example:8080"]

it.live("keeps the published origins independent of the listener port", () => Effect.gen(function* () {
  yield* runServerCommand([...postgres, "--data-dir=.", "--port=0", ...published], (config) => Effect.sync(() => {
    expect(config).toStrictEqual({
      host: settings.listener.host, port: 0, dataFolder: resolve("."), database,
      deskOrigin: "https://desk.tail.ts.net", htmlOrigin: "http://html.example:8080",
    })
  }))
}))

it.live.each([
  ...published.map((flag) => [flag, flag]),
  ["--extension-id=" + "a".repeat(32)],
  ["--desk-origin=https://desk", "--html-origin=https://desk"],
  ...["null", "https://*.example", "http://0.0.0.0", "http://[::]", "https://desk:0", "https://desk:65536",
    "file:///desk", "https://user@desk", "https://desk/", "https://desk?x", "https://desk#x",
  ].map((value) => [`--desk-origin=${value}`]),
].map((flags) => ({ flags })))("rejects $flags before serving", ({ flags }) => Effect.gen(function* () {
  yield* Effect.flip(runServerCommand([...postgres, "--data-dir=.", ...flags], () => Effect.void))
}))

const split = ["--desk-origin=https://review.example:8443", "--html-origin=https://review.example:10000"]

it.live.each([
  { flags: ["--port=7979", "--html-port=7980", ...split], port: 7979, htmlPort: 7980 },
  { flags: ["--port=0", "--html-port", "65535", ...split], port: 0, htmlPort: 65535 },
])("loads the isolated HTML listener port $htmlPort beside port $port", ({ flags, port, htmlPort }) =>
  Effect.gen(function* () {
    const calls: ServerConfig[] = []
    yield* runServerCommand([...postgres, "--data-dir=.", ...flags], (config) => Effect.sync(() => { calls.push(config) }))
    expect(calls).toStrictEqual([{
      host: settings.listener.host, port, htmlPort, dataFolder: resolve("."), database,
      deskOrigin: "https://review.example:8443", htmlOrigin: "https://review.example:10000",
    }])
  }))

it.live.each([
  { flags: ["--html-port=7980"] },
  { flags: ["--html-port=7980", split[0] ?? ""] },
  { flags: ["--html-port=7980", split[1] ?? ""] },
  { flags: ["--port=7980", "--html-port=7980", ...split] },
  { flags: ["--port=0", "--html-port=0", ...split] },
  ...["-1", "65536", "1.5", "abc", ""].map((value) => ({ flags: [`--html-port=${value}`, ...split] })),
])("rejects the HTML listener flags $flags before serving", ({ flags }) =>
  Effect.gen(function* () {
    const calls: ServerConfig[] = []
    const error = yield* Effect.flip(runServerCommand([...postgres, "--data-dir=.", ...flags], (config) => Effect.sync(() => { calls.push(config) })))
    expect(error).toMatchObject({ _tag: "SchemaError" })
    expect(calls).toStrictEqual([])
  }))

it.live("reports a CLI parsing failure for a repeated HTML listener port", () =>
  Effect.gen(function* () {
    const error = yield* Effect.flip(runServerCommand([...postgres, "--data-dir=.", "--html-port=7980", "--html-port=7981", ...split], () => Effect.void))
    expect(error).toMatchObject({ _tag: "ShowHelp" })
  }))

it.live("selects PostgreSQL with its connection flags and the configured default port", () =>
  Effect.gen(function* () {
    const calls: ServerConfig[] = []
    yield* runServerCommand(["--data-dir=.", ...postgres], (config) => Effect.sync(() => { calls.push(config) }))
    expect(calls.map(({ database }) => database)).toStrictEqual([{
      host: "db.internal", port: settings.database.postgres.port, database: "desk", user: "desk",
      passwordFile: "/run/secrets/postgres-password",
    }])
  }))

it.live.each([
  { flags: [], key: "postgres-host" },
  ...postgres.map((flag) => {
    const key = flag.slice(2, flag.indexOf("="))
    return { flags: postgres.filter((other) => other !== flag), key }
  }),
  { flags: [...postgres, "--postgres-port=0"], key: "postgres-port" },
  { flags: [...postgres, "--postgres-port=65536"], key: "postgres-port" },
  { flags: ["--postgres-host=bad/host", ...postgres.slice(1)], key: "postgres-host" },
])("names $key when the database flags are missing or invalid", ({ flags, key }) =>
  Effect.gen(function* () {
    const calls: ServerConfig[] = []
    const error = yield* Effect.flip(runServerCommand(["--data-dir=.", ...flags], (config) => Effect.sync(() => { calls.push(config) })))
    expect(error).toMatchObject({ _tag: "SchemaError" })
    expect(String(error)).toContain(`["${key}"]`)
    expect(calls).toStrictEqual([])
  }))
