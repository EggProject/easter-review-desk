import { fileURLToPath } from "node:url"
import { browserPlan } from "../../.github/scripts/affected/browser-plan.ts"
import graph from "../../turbo.json" with { type: "json" }
import { createHash } from "node:crypto"
import { isDeepStrictEqual } from "node:util"
import { config } from "@easter-review-desk/browser-harness/config"
import { execFileSync } from "node:child_process"
import { access, cp, mkdir, mkdtemp, rm, writeFile, readdir, readFile, lstat, symlink } from "node:fs/promises"
import { join, resolve, relative } from "node:path"
import { tmpdir } from "node:os"
import { writeBatch } from "./batch-project.ts"
import { writeFixtureProject as editor } from "../../packages/test-kit/browser/batch-editor/fixture-source.ts"
import { writeFixtureProject as palette } from "../../packages/test-kit/browser/command-palette/fixture-source.ts"
import { suite as paletteSettings } from "../../packages/test-kit/browser/command-palette/config.ts"
import { writeFixtureProject as panel } from "../../packages/test-kit/browser/decision-panel/fixture-source.ts"
import { suite as panelSettings } from "../../packages/test-kit/browser/decision-panel/config.ts"
import { CLOCK } from "../../packages/test-kit/browser/decision-panel/fixture-data.ts"
import { writeFixtureProject as marks } from "../../packages/test-kit/browser/image-marks/fixture-source.ts"
import { writeFixtureProject as pair } from "../../packages/test-kit/browser/image-pair/fixture-source.ts"
import { imagePair } from "../../packages/test-kit/browser/image-pair/config.ts"
import { writeFixtureProject as variants } from "../../packages/test-kit/browser/image-variants/fixture-source.ts"
import { writeFixtureProject as frame } from "../../packages/test-kit/browser/review-frame/fixture-source.ts"
import { writeFixtureProject as diff } from "../../packages/test-kit/browser/text-diff/fixture-source.ts"
import { writeFixtureProject as video } from "../../packages/test-kit/browser/video-marks/fixture-source.ts"
import { webFolder } from "../../packages/test-kit/browser/html-viewer/assets.ts"
import { writeHtmlProject } from "../../packages/test-kit/browser/html-viewer/project.ts"
import { writeFixtureProject as viewer } from "../../packages/test-kit/browser/html-viewer/fixture-source.ts"
import { fixtureAppTsx as variantApp } from "../../packages/test-kit/browser/html-variants/fixture-source.ts"
import { fixtureApp } from "../../packages/test-kit/browser/html-mark-capture/fixture-app.ts"
import { options as variantOptions } from "../../packages/test-kit/browser/html-variants/config.ts"
import { options } from "../../packages/test-kit/browser/html-mark-capture/config.ts"
import { fixtureView } from "../../packages/test-kit/browser/frame-messages/fixture-view.ts"
import { main as marking } from "../../packages/test-kit/browser/batch-marking/fixture-entry.ts"
import { main as results } from "../../packages/test-kit/browser/batch-results/fixture-entry.ts"
import { writeProject as arrival } from "../../packages/test-kit/browser/arrival-notification/bundle.ts"
import { buildProbe as live } from "../../packages/test-kit/browser/live-state/bundle.ts"
import { buildProbe as storage } from "../../packages/test-kit/browser/submission-storage/bundle.ts"
import { writeProject as history } from "../../packages/test-kit/browser/decision-history/bundle.ts"
import { buildFixture as changes } from "../../packages/test-kit/browser/review-changes/bundle.ts"
import { writeProject as submissions } from "./submissions-project.ts"
import { suite as submission } from "../../packages/test-kit/browser/submissions/config.ts"
import { suite as session } from "../../packages/test-kit/browser/session-announcement/config.ts"

const root = resolve(import.meta.dirname, "../..")
const web = join(root, "apps/web")


// These generators take the origin as a literal. Resolve it from the served document instead.
function dynamicOrigin(template: (origin: string) => string) {
  const marker = JSON.stringify("__HTML_ORIGIN__")
  const source = template("__HTML_ORIGIN__")
  if (!source.includes(marker)) throw new Error("Missing HTML origin in fixture")
  return source.replaceAll(marker, "document.documentElement.dataset.htmlOrigin!")
}

const builders: Record<string, (folder: string) => Promise<string>> = {
  "live-state": live,
  "submission-storage": storage,
  "review-changes": changes,
}

const projects: Record<string, (folder: string, app: string) => Promise<string>> = {
  "arrival-notification": arrival,
  "decision-history": history,
  "batch-editor": editor,
  "batch-marking": (folder) => writeBatch(folder, marking),
  "batch-results": (folder) => writeBatch(folder, results),
  "command-palette": palette,
  "decision-panel": (folder) => panel(folder, web, CLOCK),
  "image-marks": marks,
  "image-pair": (folder) => pair(folder, web, imagePair.build.directory),
  "image-variants": variants,
  "review-frame": frame,
  "text-diff": diff,
  "video-marks": video,
  "html-viewer": (folder) => viewer(folder, web),
  "html-variants": (folder) => writeHtmlProject(folder, web, variantApp(), "Review Desk HTML Variants Fixture"),
  "frame-messages": (folder) => viewer(folder, web, dynamicOrigin(fixtureView)),
  "html-mark-capture": (folder) => writeHtmlProject(folder, webFolder, dynamicOrigin(fixtureApp), "Review Desk", { includeVideo: true }),
  submissions: (folder) => submissions(folder, submission.screenBase),
  "session-announcement": (folder) => submissions(folder, session.assignmentBase),
}

export async function buildPage(name: string, destination: string) {
  const write = projects[name]
  const build = builders[name]
  const folder = await mkdtemp(join(tmpdir(), "browser-project-"))
  try {
    const prepare = build ?? write
    if (!prepare) throw new Error(`Unknown fixture ${name}`)
    const dist = await prepare(folder, web)
    const empty = name === "command-palette" ? paletteSettings.emptyOutDir :
      name === "decision-panel" ? panelSettings.emptyOutDir : true
    if (!build) execFileSync(process.execPath, [
      join(web, "node_modules/vite/bin/vite.js"), "build", folder, "--config", join(folder, "vite.config.mts"),
      name === "image-pair" ? imagePair.build.outputFlag : "--outDir", dist,
      name === "image-pair" ? imagePair.build.cleanFlag : empty ? "--emptyOutDir" : "--emptyOutDir=false",
      "--logLevel", name === "html-mark-capture" ? options.logLevel : name === "html-variants" ? variantOptions.logLevel : "warn",
    ], { cwd: web, stdio: ["ignore", 2, 2] })
    await access(join(dist, "index.html"))
    await cp(dist, join(destination, name), { recursive: true })
  } finally {
    await rm(folder, { recursive: true, force: true })
  }
}

const product = join(root, "packages/test-kit/dist/browser")
const output = join(product, "pages")

function revision() {
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim()
  const head = git("rev-parse", "HEAD")
  const main = git("rev-parse", "origin/main")
  return { head, main, base: git("merge-base", main, head) }
}

function prerequisites(suites: readonly string[]) {
  const result = new Set<string>()
  for (const suite of suites) {
    const key = `@easter-review-desk/test-kit#browser:${suite}`
    const tasks: Record<string, { dependsOn?: string[], inputs?: string[] }> = graph.tasks
    const dependencies = tasks[key]?.dependsOn
    if (!dependencies) throw new Error("Missing browser tasks for " + suite)
    for (const dependency of dependencies) result.add(dependency.split("/")[1]?.split("#")[0] ?? "")
  }
  return result
}

async function digest(suites: readonly unknown[]) {
  const hash = createHash("sha256").update(JSON.stringify(suites))
  for (const path of (await readdir(product, { recursive: true })).sort()) {
    if (path === "manifest.json") continue
    const file = join(product, path)
    const stats = await lstat(file)
    if (stats.isDirectory()) continue
    if (!stats.isFile()) throw new Error("Invalid browser artifact " + path)
    hash.update(JSON.stringify([path, stats.size])).update(await readFile(file))
  }
  return hash.digest("hex")
}

export async function consume(suites: string[], standalone = false) {
  await access(join(product, "manifest.json")).catch((cause: unknown) => {
    throw new Error("Missing browser manifest", { cause })
  })
  const manifest: unknown = JSON.parse(await readFile(join(product, "manifest.json"), "utf8"))
  if (!manifest || typeof manifest !== "object" || !("revision" in manifest) ||
    !isDeepStrictEqual(manifest.revision, standalone ? null : revision())) throw new Error("Stale browser artifacts")
  if (!("suites" in manifest) || !Array.isArray(manifest.suites)) throw new Error("Missing suite manifest")
  const selected: unknown[] = manifest.suites
  if (suites.some(name => !selected.includes(name))) throw new Error("Incomplete browser artifacts")
  if (!("digest" in manifest) || manifest.digest !== await digest(selected)) throw new Error("Corrupt browser artifacts")
  const dependencies = prerequisites(suites)
  const target = join(root, "dist/browser")
  // Suites that run one after another in a checkout each link their own pages.
  await rm(target, { recursive: true, force: true })
  await mkdir(target, { recursive: true })
  for (const name of await readdir(output)) {
    await symlink(relative(target, join(output, name)), join(target, name))
  }
  if (dependencies.has("web")) {
    await access(join(web, "dist/index.html"))
    await symlink(relative(target, join(web, "dist")), join(target, "web"))
  }
  if (suites.includes("app-shell")) {
    const { prototypeDist, prototypeSettings } = await import("@easter-review-desk/test-fixtures/prototype/config")
    const directory = fileURLToPath(prototypeDist(prototypeSettings))
    await access(join(directory, "index.html"))
    await symlink(relative(target, directory), join(target, "prototype"))
  }
  if (dependencies.has("server")) await access(join(root, "packages/hyper-transport/dist/html/frame-bootstrap.json"))
  if (suites.includes("assembled-mcp")) await access(join(root, "apps/server/dist/runtime/clock-entry.js"))
  if (suites.includes("server-restart")) await access(join(root, "apps/server/dist/runtime/main.js"))
  if (dependencies.has("extension")) {
    await access(join(root, "apps/extension", config.extensionBuild, "manifest.json"))
    await writeFile(join(target, "extension.status"), "0")
  }
  console.log("Browser consumer", JSON.stringify({ suites, digest: manifest.digest }))
}

export async function produce(names: string[], identity: ReturnType<typeof revision> | null) {
  const suites = new Set(names)
  if (identity === null) {
    for (const name of prerequisites(names)) {
      if (name === "server") execFileSync("bun", ["run", "build"], {
        cwd: join(root, "packages/hyper-transport"), stdio: "inherit",
      })
      if (name !== "test-kit") execFileSync("bun", ["run", "build"], { cwd: join(root, "apps", name), stdio: "inherit" })
    }
  }
  await mkdir(join(product, ".."), { recursive: true })
  await mkdir(product)
  await mkdir(output)
  if (suites.has("theme-screens") || suites.has("i18n-screens")) {
    const { buildControlPages } = await import("./theme-build.ts")
    await buildControlPages(output)
  }
  if (suites.has("theme-screens")) {
    const { buildThemePages } = await import("./theme-build.ts")
    await buildThemePages(output)
  }
  if (suites.has("ci-browser-smoke")) {
    await cp(join(root, "packages/test-kit/browser/chrome-driver/extension"), join(product, "extension"), { recursive: true })
  }
  if (["html-variants", "html-capture-errors", "extension-flows"].some((name) => suites.has(name))) suites.add("html-mark-capture")
  if (suites.has("submission-tools") || suites.has("live-page-submit")) suites.add("submissions")
  // Static probes share the same HTTP origin as the compiled fixtures.
  for (const name of ["batch-storage", "mark-storage", "intake-observation", "lifecycle-observation",
    "media-http", "image-crops", "html-anchor", "app-shell"]) {
    if (!suites.has(name)) continue
    const source = join(root, "packages/test-kit/browser", name)
    const files = name === "app-shell" ? ["frame-host.html", "overflow-frame.html"] : ["index.html", "app.js"]
    if (name === "media-http") files.push("frames")
    await mkdir(join(output, name), { recursive: true })
    for (const file of files) await cp(join(source, file), join(output, name, file), { recursive: true })
  }
  for (const name of [...Object.keys(builders), ...Object.keys(projects)]) {
    if (!suites.has(name)) continue
    console.log("Building browser fixture", name)
    await buildPage(name, output)
  }
  const manifest = { revision: identity, suites: names, digest: await digest(names) }
  await writeFile(join(product, "manifest.json"), JSON.stringify(manifest))
  console.log("Browser producer", JSON.stringify(manifest))
}

if (import.meta.main && process.env.CI === "true") {
  const identity = revision()
  const groups = browserPlan(root, identity.base, identity.head).include
  await produce(groups.flatMap(group => group.suites.split(" ")), identity)
}
