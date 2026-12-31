import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import ts from "typescript"
import manifest from "../../package.json" with { type: "json" }
import policy from "./package-boundaries.json" with { type: "json" }
import { styleImports, themeList, themeRegistry } from "../../.github/scripts/affected/style-inputs.ts"
import { packageInputs } from "./package-inputs.ts"

function references(file: string, text: string) {
  const names = new Set<string>()
  function collect(source: string, directory?: string) {
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      names.add(directory && fileName.startsWith(".") ? directory + "/" + fileName : fileName)
    }
  }
  collect(text)
  // Generated test programs and URL-based entry points bypass the import graph.
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && node.expression.getText() === "import.meta.resolve") {
      const [name] = node.arguments
      if (name && ts.isStringLiteralLike(name)) names.add(name.text)
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      if (/^\s*(?:import|export)\b/mu.test(node.text)) {
        const call = ts.findAncestor(node, ts.isCallExpression)
        const options = call?.arguments.find(ts.isObjectLiteralExpression)
        const setting = options?.properties.find(property => property.name?.getText() === "cwd")
        const value = setting && ts.isPropertyAssignment(setting) ? setting.initializer : undefined
        const url = value && ts.isCallExpression(value) ? value.arguments[0] : value
        const path = url && ts.isNewExpression(url) && url.expression.getText() === "URL" ? url.arguments?.[0] : url
        collect(node.text, path && ts.isStringLiteralLike(path) ? path.text : undefined)
      }
      if (node.text.startsWith(".") && ts.isNewExpression(node.parent) && node.parent.expression.getText() === "URL") {
        // A shared package can also reach an application by loading its settings or starting a command in it.
        const application = /^packages\/[^/]+\/src\//u.test(file) && join(dirname(file), node.text).startsWith("apps/")
        if (application || /\.[cm]?[jt]sx?$/u.test(node.text)) names.add(node.text)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true))
  return names
}

export function boundaryViolations(root: string, folders: readonly string[], files: readonly string[]) {
  const inputs = packageInputs(root, folders)
  const problems = new Set<string>()
  const edges = new Map<string, Set<string>>()
  const isTest = (file: string) => policy.testPackages.some(folder => file.startsWith(folder + "/")) ||
    /\/(?:tests?|__tests__|fixtures)\/|\/(?:vitest|playwright)\.config\.|\.(?:test|spec)\.[cm]?[jt]sx?$/iu.test(file)
  function inspect(file: string, target: string, source: string, internal: boolean, runtime: boolean) {
    const from = inputs.owner(file)?.folder
    const to = inputs.owner(target)?.folder
    if (!from || !to) return
    const report = (rule: string) => problems.add(rule + ": " + file + " -> " + source)
    if (runtime && !isTest(file) && isTest(target)) report("production to test")
    if (from === to) return
    const dependencies = edges.get(from) ?? new Set<string>()
    dependencies.add(to)
    edges.set(from, dependencies)
    if (to.startsWith("apps/")) report(from.startsWith("apps/") ? "application to application" : "package to application")
    else if (internal) report("private module")
  }
  for (const item of inputs.packages) {
    for (const [name, path] of item.targets) {
      if (name.includes("*") && !Object.entries(policy.wildcards).some(([folder, pattern]) =>
        folder === item.folder && pattern === name)) problems.add("wildcard export: " + item.folder + " -> " + name)
      if (typeof path === "string" && !path.includes("*") && !files.includes(join(item.folder, path))) {
        problems.add("missing public entry: " + item.folder + " -> " + path)
      }
    }
    for (const { dependency, section } of item.dependencies) {
      const to = inputs.byName.get(dependency)
      if (to) inspect(item.folder + "/package.json", to.folder + "/package.json",
        section + "/" + dependency, false, section === "dependencies")
    }
  }
  for (const file of files) {
    if (!inputs.owner(file) || !/\.(?:[cm]?[jt]sx?|css)$/u.test(file)) continue
    const text = readFileSync(join(root, file), "utf8")
    const imports = file.endsWith(".css")
      ? styleImports(text, path => files.includes(join(dirname(file), path))) : references(file, text)
    for (const name of imports) {
      if (name === themeList) {
        inspect(file, themeRegistry, name, false, true)
        continue
      }
      const entry = inputs.publicEntry(name)
      const path = entry ? entry.file ?? entry.target.folder + "/package.json" : inputs.localEntry(file, name)
      if (path) inspect(file, path, name, !entry?.file, true)
    }
  }
  // A recorded dependency can still close a new cycle. Start each path at
  // its lowest workspace name to report a chain only once.
  const path = new Set<string>()
  function walk(start: string, folder: string) {
    path.add(folder)
    for (const next of edges.get(folder) ?? []) {
      if (next === start) problems.add("cycle: " + [...path, start].join(" -> "))
      else if (next > start && !path.has(next)) walk(start, next)
    }
    path.delete(folder)
  }
  for (const folder of edges.keys()) walk(folder, folder)
  return [...problems].sort()
}

export function verifyBoundaries(problems: readonly string[], legacy: readonly string[]) {
  const unexpected = problems.filter(problem => problem.startsWith("cycle: ") || !legacy.includes(problem))
  const obsolete = legacy.filter(problem => !problems.includes(problem)).map(problem => "obsolete: " + problem)
  if (unexpected.length || obsolete.length) throw new Error([...unexpected, ...obsolete].join("\n"))
}

if (import.meta.main) {
  const files = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard",
    "--", "apps", "packages"], { encoding: "utf8" }).split("\0").filter(Boolean)
  const recorded = Object.entries(policy.legacy).flatMap(([file, entries]) => entries.map(entry => file + " -> " + entry))
  verifyBoundaries(boundaryViolations(process.cwd(), manifest.workspaces, files), recorded)
}
