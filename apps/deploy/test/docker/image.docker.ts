import { execFileSync, spawnSync } from "node:child_process"
import { describe, expect, it } from "@effect/vitest"
import { onTestFinished } from "vitest"
import { Effect } from "effect"
import { repositoryRoot, source } from "../../src/operations.ts"
import { buildLabel } from "@easter-review-desk/image-build/image-build"
import { withBuilder, removeTag } from "./builder.ts"
import { recordResource } from "./records.ts"
import { localEnv } from "./stack.ts"

// Run the same probe in the actual final layer for both CPUs. A missing file
// must fail even when Docker can still start Bun as the application user.
const inspectRuntime = `
import { readFileSync, readdirSync } from "node:fs"
import sharp from "sharp"

const read = path => {
  const data = readFileSync(path, "utf8")
  if (!data.trim()) throw new Error("Empty " + path)
  return data
}
read("src/main.ts")
const pending = new Set(["."])
for (const directory of pending) {
  const manifest = JSON.parse(read(directory + "/package.json"))
  for (const [name, version] of Object.entries(manifest.dependencies ?? {})) {
    if (!version.startsWith("workspace:")) continue
    const location = directory + "/node_modules/" + name
    const dependency = JSON.parse(read(location + "/package.json"))
    if (dependency.name !== name) throw new Error("Invalid workspace " + name)
    const real = require("node:fs").realpathSync(location)
    if (!pending.has(real)) {
      pending.add(real)
      for (const file of Object.values(dependency.exports ?? {})) {
        if (typeof file === "string" && !file.includes("*")) read(real + "/" + file)
      }
    }
  }
}
const frame = JSON.parse(read("../../packages/hyper-transport/dist/html/frame-bootstrap.json"))
if (typeof frame !== "string" || !frame.trim()) throw new Error("Invalid frame")
const web = "../web/dist/"
const html = read(web + "index.html")
for (const [, file] of html.matchAll(/(?:src|href)="\\/(assets\\/[^"]+)"/g)) read(web + file)
const scripts = readdirSync(web + "assets").filter(path => path.endsWith(".js"))
const bundle = scripts.map(path => read(web + "assets/" + path)).join("\\n")
for (const label of ["Törlöd a kép megjegyzését?", "Delete the comment on this image?"]) {
  if (!bundle.includes(label)) throw new Error("Missing translation: " + label)
}
const pixels = await sharp({ create: { width: 1, height: 1, channels: 3, background: "red" } }).png().toBuffer()
const { width, height } = await sharp(pixels).metadata()
if (width !== 1 || height !== 1) throw new Error("Invalid native PNG round trip")
console.log(process.platform + "/" + process.arch)
`

function checkRuntime(tag: string, platform: string) {
  const run = ["run", "--rm", "--network", "none", "--platform", platform, "--workdir", "/app/apps/server"]
  const command = [tag, "bun", "-e", inspectRuntime]
  const architecture = execFileSync("docker", [...run, ...command], { encoding: "utf8" }).trim()
  expect(architecture).toBe(platform === "linux/amd64" ? "linux/x64" : "linux/arm64")
  const missing = spawnSync("docker", [...run, "--tmpfs", "/app/packages/hyper-transport/dist/html:ro", ...command],
    { encoding: "utf8" })
  expect(missing.status).toBe(1)
  expect(missing.stderr).toMatch(/ENOENT.*frame-bootstrap\.json/)
}

describe("the app image", () => {
  it.effect.each(["linux/amd64", "linux/arm64"])("builds for %s, has that architecture and runs as a non-root user", (platform) => Effect.sync(() => {
    withBuilder((builder) => {
      const tag = `review-desk-app:${builder}`
      const released = recordResource("image", builder)
      onTestFinished(() => {
        removeTag(tag, builder)
        released()
      })
      execFileSync("docker", ["buildx", "build", "--builder", builder, "--label", buildLabel(builder), "--platform", platform, "--build-arg", `BUN_IMAGE=${localEnv.get("BUN_IMAGE") ?? ""}`,
        "-f", source("dockerfile"), "--load", "-t", tag, repositoryRoot], { stdio: "ignore" })
      expect(execFileSync("docker", ["image", "inspect", "--format", "{{.Os}}/{{.Architecture}}", tag], { encoding: "utf8" }).trim()).toBe(platform)
      expect(execFileSync("docker", ["run", "--rm", "--platform", platform, tag, "id", "-u"], { encoding: "utf8" }).trim()).not.toBe("0")
      checkRuntime(tag, platform)
    })
  }))
})
