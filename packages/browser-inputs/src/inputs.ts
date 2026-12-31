import { globSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import ts from "typescript"
import { fontLicenses, themeSheets } from "@easter-review-desk/theme/vite/themes-file"
import { themeConfig } from "@easter-review-desk/theme/config"
import { styleImports, themeList, themeRegistry } from "../../../.github/scripts/affected/style-inputs.ts"
import hyper from "../../../vendor/hyper.json" with { type: "json" }
import { fixtureAssets } from "./fixture-assets.ts"
import { Schema } from "effect"
import { modulePath, workspaceRoot, workspaces } from "./browser-inputs.ts"

interface SuiteFiles {
  readonly uploadSource: string
  readonly probe: string
  readonly driverEvidence: string
  readonly smokeEvidence: string
}

const server = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  static: Schema.Struct({ web: Schema.NonEmptyString, document: Schema.NonEmptyString }),
})))(readFileSync(new URL("../../../apps/server/config.json", import.meta.url), "utf8"))

const kit = "packages/test-kit/"
const web = "apps/web"
const extension = "apps/extension"
const source = /\.[cm]?[jt]sx?$/
const theme = "packages/theme"
const references = new Map<string, ReadonlySet<string>>()

function runtimePaths(file: string, syntax: ts.SourceFile): string[] {
  const bindings = new Map<string, ts.Expression>()
  const reads: ts.Expression[] = []
  const calls: ts.CallExpression[] = []
  function visit(node: ts.Node): void {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer !== undefined) {
      bindings.set(node.name.text, node.initializer)
    }
    if (ts.isCallExpression(node)) {
      if (ts.isIdentifier(node.expression)) calls.push(node)
      if (/^(readFile(?:Sync)?|Bun\.file)$/.test(node.expression.getText(syntax))) {
        const path = node.arguments[0]
        if (path !== undefined) reads.push(path)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(syntax)

  function evaluate(
    node: ts.Expression,
    seen: ReadonlySet<ts.Node>,
    locals: ReadonlyMap<string, string | URL> = new Map()
  ): string | URL | undefined {
    if (seen.has(node)) return undefined
    const visited = new Set([...seen, node])
    if (ts.isStringLiteralLike(node)) return node.text
    if (node.getText(syntax) === "import.meta.url") return pathToFileURL(join(workspaceRoot, file))
    if (node.getText(syntax) === "import.meta.dirname") return dirname(join(workspaceRoot, file))
    if (ts.isIdentifier(node)) {
      const local = locals.get(node.text)
      if (local !== undefined) return local
      const value = bindings.get(node.text)
      return value === undefined ? undefined : evaluate(value, visited, locals)
    }
    if (ts.isTemplateExpression(node)) {
      let value = node.head.text
      for (const span of node.templateSpans) {
        const part = evaluate(span.expression, visited, locals)
        if (typeof part !== "string") return undefined
        value += part + span.literal.text
      }
      return value
    }
    if (ts.isNewExpression(node) && node.expression.getText(syntax) === "URL") {
      const [path, base] = (node.arguments ?? []).map((arg) => evaluate(arg, visited, locals))
      return typeof path === "string" && base instanceof URL ? new URL(path, base) : undefined
    }
    if (!ts.isCallExpression(node)) return undefined
    const args = node.arguments.map((arg) => evaluate(arg, visited, locals))
    const name = node.expression.getText(syntax)
    const [first] = args
    if (name === "fileURLToPath" && first instanceof URL && first.protocol === "file:") return fileURLToPath(first)
    if ((name === "join" || name === "resolve") && args.every((arg) => typeof arg === "string")) {
      return (name === "join" ? join : resolve)(...args)
    }
    if (name === "Bun.file") return first
    return undefined
  }

  const paths: string[] = []
  for (const call of calls) {
    const fn = bindings.get(call.expression.getText(syntax))
    if (fn === undefined || !ts.isArrowFunction(fn) || !ts.isCallExpression(fn.body)
      || fn.body.expression.getText(syntax) !== "Bun.file") continue
    const [parameter] = fn.parameters
    const [argument] = call.arguments
    if (parameter === undefined || !ts.isIdentifier(parameter.name) || argument === undefined) continue
    const value = evaluate(argument, new Set())
    if (value === undefined) continue
    const path = evaluate(fn.body, new Set(), new Map([[parameter.name.text, value]]))
    if (path instanceof URL && path.protocol === "file:") paths.push(relative(workspaceRoot, fileURLToPath(path)))
  }
  return reads.flatMap((read) => {
    const value = evaluate(read, new Set())
    if (value instanceof URL) return value.protocol === "file:" ? [relative(workspaceRoot, fileURLToPath(value))] : []
    return value === undefined ? [] : [relative(workspaceRoot, resolve(workspaceRoot, value))]
  }).concat(paths)
}

function referencesOf(file: string): ReadonlySet<string> {
  const cached = references.get(file)
  if (cached !== undefined) return cached

  const paths = new Set<string>()
  const text = readFileSync(join(workspaceRoot, file), "utf8")
  function imports(content: string, generated = false): void {
    const serverCwd = generated && /cwd:.*new URL\("([^"]*\/)?apps\/server\/?"/.test(text)
    for (const { fileName } of ts.preProcessFile(content, true, true).importedFiles) {
      if (generated && fileName.startsWith(".") && !serverCwd) continue
      const entry = workspaces.publicEntry(fileName)
      if (entry) paths.add(entry.target.folder + "/package.json")
      const dependency = modulePath(serverCwd ? "apps/server/package.json" : file, fileName)
      if (dependency !== undefined) paths.add(dependency)
    }
  }
  imports(text)
  // The web build reads this stylesheet to inline the initial screen in the document.
  if (file === `${theme}/src/vite/splash.ts`) paths.add(`${theme}/src/splash.css`)
  if (file === "packages/theme/src/vite/plugin.ts") {
    for (const license of fontLicenses(themeSheets([]))) paths.add(relative(workspaceRoot, license.file))
  }
  if (file === "packages/browser-harness/src/browser/login.ts") paths.add("apps/server/test/auth/seed-browser-user.ts")
  // The static loader resolves both configured artifacts relative to its own module.
  if (file === "apps/server/src/runtime/static.ts") {
    for (const artifact of [server.static.web, server.static.document]) {
      paths.add(join(dirname(file), artifact))
    }
  }

  // Child process entries, bundle entries and fixture reads can sit outside the import graph.
  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && node.expression.getText(syntax) === "import.meta.resolve") {
      const [name] = node.arguments
      if (name && ts.isStringLiteralLike(name)) {
        const dependency = modulePath(file, name.text)
        if (dependency) paths.add(dependency)
        const entry = workspaces.publicEntry(name.text)
        if (entry) paths.add(entry.target.folder + "/package.json")
      }
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      const path = node.text
      if (/^\s*import /m.test(path)) imports(path, true)
      if (/[\r\n]/.test(path)) return
      if (/^(apps|packages|docs)\//.test(path)) {
        paths.add(path)
      } else if (path.startsWith(".") || /\.(html|css|jsx|tsx?|js|json)$/.test(path)) {
        const target = relative(workspaceRoot, resolve(workspaceRoot, dirname(file), path))
        if (!target.startsWith("docs/evidence/")) {
          paths.add(target === web && text.includes('"run", "build"') ? `${web}/dist` : target)
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  const syntax = ts.createSourceFile(file, text, ts.ScriptTarget.Latest)
  visit(syntax)
  for (const path of runtimePaths(file, syntax)) paths.add(path)
  references.set(file, paths)
  return paths
}

export function styleReferences(file: string, text: string): string[] {
  const localFile = (name: string) => statSync(join(workspaceRoot, dirname(file), name), { throwIfNoEntry: false })?.isFile() === true
  const references = styleImports(text, localFile).flatMap(name => {
    if (name === themeList) return [themeRegistry, ...themeConfig.themes.map(({ file: sheet }) => `${theme}/${sheet}`)]
    if (name.startsWith(".")) return [join(dirname(file), name)]
    const entry = modulePath(file, name)
    return entry ? [entry] : []
  })
  return [...new Set(references)]
}

function dependencies(entries: readonly string[]): Set<string> {
  const pending = new Set(entries)
  const inputs = new Set<string>()
  for (const path of pending) {
    if (path === "apps/server/dist/html/frame-bootstrap.js") {
      pending.add("apps/server/build-frame.ts")
      continue
    }
    if (path.startsWith(`${web}/dist`)) {
      for (const file of globSync(`${web}/public/**/*`, { cwd: workspaceRoot })) pending.add(file)
      for (const entry of ["src/main.tsx", "index.html", "vite.config.ts", "tsconfig.json", "package.json"]) {
        pending.add(`${web}/${entry}`)
      }
    }
    if (path === web) {
      pending.add(`${web}/package.json`)
      pending.add(`${web}/src/index.css`)
    }
    if (path === extension || path.startsWith(`${extension}/.output`)) {
      for (const file of globSync(`${extension}/{src/entrypoints,src/assets,public}/**/*`, { cwd: workspaceRoot })) pending.add(file)
      for (const entry of ["wxt.config.ts", "tsconfig.json", "package.json"]) pending.add(`${extension}/${entry}`)
    }
    if (path.startsWith("dist/browser/") || path.startsWith("../") || path.includes("/.output/") || path.includes("/dist/")) continue
    if (!statSync(join(workspaceRoot, path), { throwIfNoEntry: false })?.isFile()) continue
    inputs.add(path)
    if (source.test(path)) for (const dependency of referencesOf(path)) pending.add(dependency)
    if (path.endsWith(".css")) {
      for (const dependency of styleReferences(path, readFileSync(join(workspaceRoot, path), "utf8"))) pending.add(dependency)
    }
  }
  return inputs
}

export function importedInputs(suite: string, files: SuiteFiles, snapshotText?: string): string[] {
  const own = `${kit}browser/${suite}/`
  const tests = globSync(`${own}**/*`, { cwd: workspaceRoot })
    .filter((file) => /\.(spec|test)\.[cm]?[jt]sx?$/i.test(file))
  // The prebuild launches these projects outside the spec import graph.
  const entries = [...tests]
  if (suite === "server-restart") entries.push("apps/server/src/main.ts")
  if (suite === "assembled-mcp") entries.push("apps/server/test/runtime/clock-entry.ts")
  if (["batch-editor", "command-palette", "decision-panel", "html-variants"].includes(suite)) {
    entries.push(web, `${own}fixture-source.ts`)
  }
  if (suite === "batch-marking" || suite === "batch-results") {
    entries.push(`${own}fixture-entry.ts`, "scripts/browser/batch-project.ts", `${web}/build-options.ts`)
  }
  if (["extension-flows", "html-capture-errors", "html-mark-capture", "html-variants"].includes(suite)) {
    entries.push(web, `${kit}browser/html-mark-capture/fixture-app.ts`,
      `${kit}browser/html-viewer/assets.ts`, `${kit}browser/html-viewer/project.ts`)
  }
  if (["app-routes", "extension-flows", "i18n-screens", "inbox", "review-flows", "review-send", "server-mark-reload",
    "session-announcement", "text-diff", "theme-screens"].includes(suite)) {
    entries.push(`${web}/dist`, `${kit}browser/inbox/bundle.ts`)
  }
  if (suite === "app-shell") entries.push(`${web}/dist`, "packages/test-fixtures/src/prototype/config.ts")
  if (["decision-history", "live-state", "submission-storage", "review-changes"].includes(suite)) entries.push(`${own}bundle.ts`)
  if (["image-pair", "image-variants", "image-marks", "review-frame", "text-diff"].includes(suite)) {
    entries.push(web, `${own}fixture-source.ts`)
  }
  if (suite === "html-viewer") entries.push(web, `${own}fixture-source.ts`, `${own}project.ts`)
  if (["submissions", "submission-tools", "live-page-submit"].includes(suite)) entries.push("scripts/browser/submissions-project.ts")
  if (suite === "frame-messages") entries.push(web, `${own}fixture-view.ts`, `${kit}browser/html-viewer/fixture-source.ts`)
  if (suite === "video-marks") entries.push(web, `${own}fixture-source.ts`)
  // The browser step packages the prebuilt web and frame with the server sources.
  if (suite === "docker-deploy") {
    entries.push("apps/server/src/main.ts", "apps/server/build-frame.ts", `${web}/dist`,
      ...["deployment-settings", "image-build", "upgrade-checks", "test-kit",
        "browser-harness", "browser-inputs", "test-fixtures", "planner-tests"].map(name => `packages/${name}/package.json`),
      ...["Dockerfile", "Dockerfile.dockerignore", "compose.yaml", "local.env"].map((name) => `apps/deploy/docker/${name}`))
  }
  if (suite === "session-announcement") entries.push("scripts/browser/submissions-project.ts")
  if (suite === "live-page-submit" || suite === "theme-screens" || suite === "i18n-screens") {
    entries.push(...["index.html", "style.css", "app.js"].map((name) => `${kit}browser/live-page-marks/${name}`))
  }
  if (suite === "theme-screens") {
    entries.push("scripts/browser/theme-build.ts", files.probe)
    entries.push(...globSync("docs/design/logo/opus/2/*.{svg,png}", { cwd: workspaceRoot }))
  }
  if (suite === "theme-screens" || suite === "i18n-screens") {
    entries.push(...["ures", "sajat", "media", "meta"].map((name) => `${kit}fixtures/theme-screens/frames/${name}.html`))
  }
  const inputs = dependencies(entries)
  // The runtime image copies every pinned Hyper file, including the three licenses.
  if (suite === "docker-deploy") for (const file of Object.keys(hyper.sha256)) inputs.add(file)
  // The runtime build also emits the worker used by the session suite.
  if (["server-restart", "assembled-mcp", "session-announcement"].includes(suite)) {
    inputs.add("apps/server/test/runtime/prebuild.ts")
  }
  // TypeScript resolves the declaration. Bun also consumes the Markdown itself.
  if (suite === "chrome-driver") inputs.add(join(own, files.driverEvidence, "driver.png"))
  if (suite === "ci-browser-smoke") inputs.add(join(own, files.smokeEvidence))
  // The shared upload module also exposes text-only builders that never read the video.
  if (inputs.has(`${kit}browser/app-routes/fixtures.ts`)
    && !inputs.has("packages/test-fixtures/src/browser/server-restart/prototype.ts")
    && !tests.some((file) => /\bnineKindFixtures\(/.test(readFileSync(join(workspaceRoot, file), "utf8")))) {
    inputs.delete(`${kit}fixtures/prototype/media/recording.mp4`)
  }
  for (const asset of fixtureAssets(suite, snapshotText, files.uploadSource)) inputs.add(asset)
  if (inputs.has(`${own}provenance.ts`)) {
    for (const name of ["checkbox", "compare-slider", "media-player", "spinner"]) {
      inputs.add(`${web}/src/components/ui/${name}.tsx`)
    }
  }
  if (inputs.has(`${own}source.spec.ts`) && suite === "live-page-marks") {
    for (const name of ["button", "field", "label", "scroll-area", "separator", "textarea", "toggle"]) {
      inputs.add(`${web}/src/components/ui/${name}.tsx`)
    }
  }
  if ([...inputs].some((file) => file.startsWith("apps/server/"))) inputs.add("apps/server/package.json")
  inputs.add("bun.lock")
  inputs.add("package.json")
  if (inputs.has(`${web}/package.json`) || inputs.has(`${extension}/package.json`)) inputs.add("tsconfig.base.json")
  return [...inputs].filter((path) => !path.startsWith(own)).map((path) =>
    path.startsWith(kit) ? path.slice(kit.length) : `$TURBO_ROOT$/${path}`).sort()
}
