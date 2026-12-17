import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { main } from "./fixture-entry.ts"
import { compilerRuntimeAliasSource } from "../../src/browser/compiler-runtime-alias.ts"

const web = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const src = join(web, "src")
const effect = fileURLToPath(import.meta.resolve("effect"))
const root = await mkdtemp(join(tmpdir(), "batch-results-web-"))
const dist = join(root, "dist")
process.on("exit", () => {
  rmSync(root, { recursive: true, force: true })
})
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => process.exit(0))
}

await symlink(join(web, "node_modules"), join(root, "node_modules"))
await Promise.all([
  writeFile(
    join(root, "index.html"),
    `<!doctype html><html lang="hu">
<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<div id="root"></div><script type="module" src="/main.tsx"></script></html>`
  ),
  writeFile(join(root, "main.tsx"), main),
  writeFile(
    join(root, "fixture.css"),
    `@import "${src}/index.css";\n@source "${src}";`
  ),
  writeFile(
    join(root, "vite.config.mts"),
    `import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { webBuildConfig } from ${JSON.stringify(fileURLToPath(new URL("../../../../apps/web/src/build-options.ts", import.meta.url)))}
export default defineConfig(({ command }) => ({
  ...webBuildConfig(command, react(), tailwindcss()),
  root: ${JSON.stringify(root)},
  resolve: { alias: [
    { find: "@", replacement: ${JSON.stringify(src)} },
    ${compilerRuntimeAliasSource},
    { find: /^effect$/, replacement: ${JSON.stringify(effect)} },
  ] },
}))`
  ),
])
execFileSync(
  process.execPath,
  [
    join(web, "node_modules/vite/bin/vite.js"),
    "build",
    "--config",
    join(root, "vite.config.mts"),
    "--outDir",
    dist,
    "--logLevel",
    "warn",
  ],
  { cwd: web, stdio: ["ignore", 2, 2] }
)

const encoder = new TextEncoder()
const streams = new Set<ReadableStreamDefaultController<Uint8Array>>()
let deskState: unknown
const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
}

function encodeEvent(payload: unknown) {
  return encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
}

function broadcast(payload: unknown) {
  const chunk = encodeEvent(payload)
  for (const stream of streams) {
    try {
      stream.enqueue(chunk)
    } catch {
      streams.delete(stream)
    }
  }
}

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  idleTimeout: 0,
  async fetch(request) {
    const url = new URL(request.url)
    if (url.pathname === "/api/events" && request.method === "GET") {
      let controller: ReadableStreamDefaultController<Uint8Array> | undefined
      const stream = new ReadableStream<Uint8Array>({
        start(current) {
          controller = current
          streams.add(current)
          current.enqueue(encoder.encode("retry: 100\n\n"))
          if (deskState !== undefined) {
            current.enqueue(encodeEvent({ kind: "snapshot", state: deskState }))
          }
        },
        cancel() {
          if (controller) streams.delete(controller)
        },
      })
      return new Response(stream, {
        headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      })
    }
    if (url.pathname === "/event-feed/desk" && request.method === "POST") {
      const state: unknown = await request.json()
      deskState = state
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/event-feed/publish" && request.method === "POST") {
      const event: unknown = await request.json()
      broadcast(event)
      return new Response(null, { status: 204 })
    }
    if (url.pathname === "/event-feed/drop" && request.method === "POST") {
      if (streams.size === 0) return new Response("No active event stream", { status: 409 })
      for (const controller of [...streams]) {
        try {
          controller.close()
        } catch {
          streams.delete(controller)
        }
      }
      streams.clear()
      return new Response(null, { status: 204 })
    }
    const relative =
      url.pathname === "/"
        ? "index.html"
        : decodeURIComponent(url.pathname.slice(1))
    if (relative.split("/").includes("..")) {
      return new Response(null, { status: 404 })
    }
    const file = Bun.file(join(dist, relative))
    if (!(await file.exists())) return new Response(null, { status: 404 })
    const extension = relative.slice(relative.lastIndexOf("."))
    return new Response(file, {
      headers: { "content-type": contentTypes[extension] ?? file.type },
    })
  },
})
console.log(JSON.stringify({ url: server.url.origin }))
