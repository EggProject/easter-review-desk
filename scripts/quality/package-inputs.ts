import { existsSync, readFileSync } from "node:fs"
import { dirname, join, relative, resolve } from "node:path"
import ts from "typescript"
import policy from "./package-boundaries.json" with { type: "json" }

function entries(value: unknown): [string, unknown][] {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.entries(value) : []
}

function unparenthesized(expression: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(expression) ? unparenthesized(expression.expression) : expression
}

// TypeScript's import list omits the paths resolved for URL and filesystem reads.
export function resolvedModuleSpecifier(node: ts.Node): string | undefined {
  if (!ts.isCallExpression(node)) return
  const access = unparenthesized(node.expression)
  if (!ts.isPropertyAccessExpression(access) && !ts.isElementAccessExpression(access)) return
  const target = unparenthesized(access.expression)
  if (!ts.isMetaProperty(target) || target.keywordToken !== ts.SyntaxKind.ImportKeyword || target.name.text !== "meta") return
  if (ts.isPropertyAccessExpression(access)) {
    if (access.name.text !== "resolve") return
  } else {
    const key = unparenthesized(access.argumentExpression)
    if (!ts.isStringLiteralLike(key) || key.text !== "resolve") return
  }
  const [argument] = node.arguments
  const name = argument && unparenthesized(argument)
  return name && ts.isStringLiteralLike(name) ? name.text : undefined
}

// Node repeats the capture for every target wildcard. A callback keeps
// replacement tokens such as $& literal in file names.
function expandWildcard(target: string, capture: string) {
  return target.replaceAll("*", () => capture)
}

function readPackage(root: string, folder: string) {
  const file = join(root, folder, "package.json")
  const manifest: unknown = JSON.parse(readFileSync(file, "utf8"))
  const fields = new Map(entries(manifest))
  const name = fields.get("name")
  if (typeof name !== "string") throw new Error("Missing package name in " + folder)
  const exported = fields.get("exports")
  const targets = new Map(typeof exported === "string" ? [[".", exported]] : entries(exported))
  const dependencies = ["dependencies", "devDependencies"].flatMap(section =>
    entries(fields.get(section)).map(([dependency]) => ({ dependency, section })))
  const configuration = join(root, folder, "tsconfig.json")
  const options = existsSync(configuration)
    ? ts.getParsedCommandLineOfConfigFile(configuration, {}, {
      ...ts.sys, onUnRecoverableConfigFileDiagnostic: issue => { throw new Error(ts.flattenDiagnosticMessageText(issue.messageText, "\n")) },
    })?.options : undefined
  // TypeScript limits both sides of each paths mapping (TS5061 and TS5062).
  for (const [pattern, substitutions] of Object.entries(options?.paths ?? {})) {
    for (const path of [pattern, ...substitutions]) {
      if (path.indexOf("*") !== path.lastIndexOf("*")) {
        throw new Error(folder + " paths entries allow at most one wildcard: " + path)
      }
    }
  }
  return { name, folder, targets, dependencies, options }
}

export function packageInputs(root: string, folders: readonly string[]) {
  const packages = folders.filter(folder => !folder.startsWith("vendor/")).map(folder => readPackage(root, folder))
  const byName = new Map(packages.map(item => [item.name, item]))
  if (byName.size !== packages.length) throw new Error("Duplicate workspace name")
  const byFolder = new Map(packages.map(item => [item.folder, item]))
  const owner = (file: string) => byFolder.get(file.split("/").slice(0, 2).join("/"))

  // Desk export keys are exact names or end in a single wildcard.
  function publicEntry(name: string) {
    const target = byName.get(name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/"))
    if (!target) return
    const key = "." + name.slice(target.name.length)
    let path = target.targets.get(key)
    if (!target.targets.has(key)) {
      for (const [pattern, value] of target.targets) {
        if (!pattern.endsWith("/*") || !key.startsWith(pattern.slice(0, -1)) || typeof value !== "string") continue
        path = expandWildcard(value, key.slice(pattern.length - 1))
        break
      }
    }
    const file = typeof path === "string" && path.startsWith("./") && !key.split("/").includes("..")
      ? join(target.folder, path) : undefined
    return { target, file: file?.startsWith(target.folder + "/") ? file : undefined }
  }

  function localEntry(file: string, name: string) {
    // The browser fixtures compile their generated entries with the client's Vite aliases.
    const host = Object.entries(policy.fixtureAliases).find(([path]) => file.startsWith(path + "/"))?.[1]
    const workspace = host ? byFolder.get(host) : owner(file)
    const options = workspace?.options
    if (workspace && options?.paths) {
      const aliases = Object.keys(options.paths).filter(key => key.endsWith("*") && name.startsWith(key.slice(0, -1)))
      const key = Object.hasOwn(options.paths, name) ? name : aliases.sort((a, b) => b.length - a.length)[0]
      if (key) {
        const match = ts.resolveModuleName(name, resolve(root, file), options, ts.sys).resolvedModule
        if (match) return relative(root, match.resolvedFileName)
        // Non-code imports such as CSS and SVG have no TypeScript source.
        for (const pattern of options.paths[key] ?? []) {
          const target = key.endsWith("*") ? expandWildcard(pattern, name.slice(key.length - 1)) : pattern
          const asset = resolve(root, workspace.folder, target)
          if (ts.sys.fileExists(asset)) return relative(root, asset)
        }
      }
    }
    if (name.startsWith(".")) return join(dirname(file), name)
    return undefined
  }

  return { packages, byName, owner, publicEntry, localEntry }
}
