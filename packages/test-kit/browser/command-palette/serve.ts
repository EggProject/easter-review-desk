import { execFileSync } from "node:child_process"
import { rmSync } from "node:fs"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { writeFixtureProject } from "./fixture-source.ts"
import { snapshot } from "./snapshot.ts"

const webFolder = fileURLToPath(new URL("../../../../apps/web", import.meta.url))
const tmpRoot = await mkdtemp(join(tmpdir(), "command-palette-fixture-"))
process.on("exit", () => {
  rmSync(tmpRoot, { recursive: true, force: true })
})
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    process.exit(0)
  })
}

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

const payload = JSON.stringify({ kind: "snapshot", state: snapshot })
const event = `event: message\ndata: ${payload}\n\n`
// The decision log reads its rows from the server and narrows them to the four fields itself.
const decisionRows = snapshot.decisions.map(({ id, outcome, optionLabel, note, reviewTitle, at }) => ({
  id, outcome, optionLabel, note, reviewTitle, at,
}))

const assets = await readdir(join(outDir, "assets"))
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  routes: {
    "/": { GET: () => new Response(Bun.file(join(outDir, "index.html"))) },
    "/api/events": {
      GET: () => new Response(event, { headers: { "content-type": "text/event-stream" } }),
    },
    "/api/decisions": { GET: () => Response.json({ decisions: decisionRows }) },
    ...Object.fromEntries(
      assets.map((name) => [
        `/assets/${encodeURIComponent(name)}`,
        { GET: () => new Response(Bun.file(join(outDir, "assets", name))) },
      ])
    ),
  },
  fetch: () => new Response(null, { status: 404 }),
})

console.log(JSON.stringify({ url: server.url.origin }))
