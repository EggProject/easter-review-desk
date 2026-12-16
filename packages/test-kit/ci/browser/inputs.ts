import { globSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import ts from "typescript"

const workspaceRoot = resolve(import.meta.dirname, "../../../..")

const kit = "packages/test-kit/"
const web = "apps/web"
const extension = "docs/extension/product"
const source = /\.[cm]?[jt]sx?$/
const compilerOptions = { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: true, resolveJsonModule: true }

function modulePath(file: string, name: string): string | undefined {
  const local = name.match(/^@easter-review-desk-mcp\/(contract|mark-engine|test-kit)\/(.+)$/)
  const library = local?.[1]
  const entry = local?.[2]
  const target = library !== undefined && entry !== undefined
    ? join(workspaceRoot, "packages", library, "src", entry)
    : name.startsWith("@/")
      ? join(workspaceRoot, file.startsWith(extension) ? `${extension}/entrypoints/options` : `${web}/src`, name.slice(2))
      : name
  if (target === name && (!name.startsWith(".") || name === "./fixture.css")) return undefined
  const resolved = ts.resolveModuleName(target, join(workspaceRoot, file), compilerOptions, ts.sys).resolvedModule
  const asset = resolve(workspaceRoot, dirname(file), target)
  if (resolved === undefined && statSync(asset, { throwIfNoEntry: false })?.isFile()) return relative(workspaceRoot, asset)
  if (resolved === undefined) throw new Error(`${file}: cannot resolve ${name}`)
  return relative(workspaceRoot, resolved.resolvedFileName)
}

const references = new Map<string, ReadonlySet<string>>()

function referencesOf(file: string): ReadonlySet<string> {
  const cached = references.get(file)
  if (cached !== undefined) return cached

  const paths = new Set<string>()
  const text = readFileSync(join(workspaceRoot, file), "utf8")
  function imports(content: string, generated = false): void {
    const serverCwd = generated && /cwd:.*new URL\("([^"]*\/)?apps\/server\/?"/.test(text)
    for (const { fileName } of ts.preProcessFile(content, true, true).importedFiles) {
      if (generated && fileName.startsWith(".") && !serverCwd) continue
      const dependency = modulePath(serverCwd ? "apps/server/package.json" : file, fileName)
      if (dependency !== undefined) paths.add(dependency)
    }
  }
  imports(text)

  // Child process entries, bundle entries and fixture reads can sit outside the import graph.
  function visit(node: ts.Node): void {
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      const path = node.text
      if (/^\s*import /m.test(path)) imports(path, true)
      if (/^(apps|packages|docs)\//.test(path)) {
        paths.add(path)
      } else if (path.startsWith(".") || /\.(html|css|jsx|tsx?|js|json)$/.test(path)) {
        const target = relative(workspaceRoot, resolve(workspaceRoot, dirname(file), path))
        paths.add(target === web && text.includes('"run", "build"') ? `${web}/dist` : target)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest))
  references.set(file, paths)
  return paths
}

function dependencies(entries: readonly string[]): Set<string> {
  const pending = new Set(entries)
  const inputs = new Set<string>()
  for (const path of pending) {
    if (path.startsWith(`${web}/dist`)) {
      for (const entry of ["src/main.tsx", "index.html", "vite.config.ts", "tsconfig.json", "package.json"]) {
        pending.add(`${web}/${entry}`)
      }
    }
    if (path === web) {
      pending.add(`${web}/package.json`)
      pending.add(`${web}/src/index.css`)
    }
    if (path === extension || path.startsWith(`${extension}/.output`)) {
      for (const file of globSync(`${extension}/{entrypoints,assets,public}/**/*`, { cwd: workspaceRoot })) pending.add(file)
      for (const entry of ["wxt.config.ts", "tsconfig.json", "package.json"]) pending.add(`${extension}/${entry}`)
    }
    if (path.startsWith("../") || path.startsWith("docs/evidence/") || path.includes("/.output/") || path.includes("/dist/")) continue
    if (!statSync(join(workspaceRoot, path), { throwIfNoEntry: false })?.isFile()) continue
    inputs.add(path)
    if (source.test(path)) for (const dependency of referencesOf(path)) pending.add(dependency)
  }
  return inputs
}

export function importedInputs(suite: string): string[] {
  const own = `${kit}browser/${suite}/`
  const tests = globSync(`${own}**/*`, { cwd: workspaceRoot })
    .filter((file) => /\.(spec|test)\.[cm]?[jt]sx?$/i.test(file))
  return [...dependencies(tests)].filter((path) => !path.startsWith(own)).map((path) =>
    path.startsWith(kit) ? path.slice(kit.length) : `$TURBO_ROOT$/${path}`).sort()
}
