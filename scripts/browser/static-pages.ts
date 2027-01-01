import { readdir } from "node:fs/promises"
import { join, resolve } from "node:path"
import { config } from "@easter-review-desk/browser-harness/config"

const root = resolve(import.meta.dirname, "../..")
const output = join(root, "dist/browser")
const folders = new Map<string, string>()
for (const name of await readdir(output)) {
  if (name === "extension.status") continue
  const folder = join(output, name)
  if (name === "extension-probe" || name === "extension-controls") {
    for (const file of ["manifest.json", "options.html", "sidepanel.html"]) {
      if (!(await Bun.file(join(folder, file)).exists())) throw new Error(`Missing ${name}/${file}`)
    }
    continue
  }
  if (!(await Bun.file(join(folder, name === "app-shell" ? "frame-host.html" : "index.html")).exists())) {
    throw new Error(`Missing index for ${name}`)
  }
  folders.set(name, folder)
}

const server = Bun.serve({
  hostname: config.fixtures.host,
  // This shared asset server runs alongside the suite that owns the configured port.
  port: config.fixtures.assetPort,
  async fetch(request) {
    const [, name, ...parts] = new URL(request.url).pathname.split("/")
    const folder = name && folders.get(name)
    if (!folder || !parts.length || parts.some((part) => !/^[A-Za-z0-9_~-][A-Za-z0-9_.~-]*$/.test(part))) {
      return new Response(null, { status: 404 })
    }
    const file = Bun.file(join(folder, ...parts))
    return await file.exists() ? new Response(file) : new Response(null, { status: 404 })
  },
})
console.log(JSON.stringify(server.url.origin))
