import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { writeFixtureProject } from "./fixture-source.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "batch-editor-fixture-"))

let stopped = false
function stop() {
  if (stopped) return
  stopped = true
  rmSync(tmpRoot, { recursive: true, force: true })
}
process.on("exit", stop)
process.on("SIGTERM", () => {
  stop()
  process.exit(0)
})
process.on("SIGINT", () => {
  stop()
  process.exit(0)
})

const outDir = await writeFixtureProject(tmpRoot, webFolder)

execFileSync(
  process.execPath,
  [
    join(webFolder, "node_modules/vite/bin/vite.js"),
    "build",
    "--config",
    join(tmpRoot, "vite.config.mts"),
    "--outDir",
    outDir,
    "--emptyOutDir",
  ],
  { cwd: webFolder, stdio: ["ignore", 2, 2] }
)

const snapshot = await Bun.file(
  new URL("../../fixtures/prototype/snapshot.json", import.meta.url)
).text()
const snapshotEvent = `{"kind":"snapshot","state":${snapshot.trim()}}`
const event = `event: message\ndata: ${snapshotEvent.replaceAll("\n", "\ndata: ")}\n\n`

async function fileRoutes(folder: string, prefix: string) {
  const files = await readdir(folder, { withFileTypes: true })
  return Object.fromEntries(
    files
      .filter((entry) => entry.isFile())
      .map(({ name }) => {
        const path = encodeURIComponent(name)
        const file = Bun.file(join(folder, name))
        return [`${prefix}/${path}`, { GET: () => new Response(file) }]
      })
  )
}

const index = Bun.file(join(outDir, "index.html"))
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(index) },
    "/api/events": {
      GET: () =>
        new Response(event, {
          headers: { "content-type": "text/event-stream" },
        }),
    },
    ...(await fileRoutes(join(outDir, "assets"), "/assets")),
    ...(await fileRoutes(
      join(fileURLToPath(new URL("../../fixtures/prototype/media", import.meta.url))),
      "/api/media"
    )),
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
