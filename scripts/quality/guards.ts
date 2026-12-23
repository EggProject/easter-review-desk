import { ESLint } from "eslint"
import { execFileSync } from "node:child_process"
import { relative, resolve } from "node:path"
import ts from "typescript"
import { testDirectories } from "../../.github/scripts/config.ts"

const root = resolve(import.meta.dir, "../..")

function unitTest(path: string): boolean {
  if (!/\.(test|spec)\.[cm]?tsx?$/u.test(path)) return false
  const folder = path.split("/").slice(0, 2).join("/")
  const directories = testDirectories(folder)
  return directories === undefined || directories.some(dir => path.startsWith(folder + "/" + dir + "/"))
}

// Resolve bindings so unrelated calls with the same spelling cannot cover a guard.
export function guardCalls(files: readonly string[]) {
  const sources = new Set(files.map(file => resolve(root, file)))
  const options: ts.CompilerOptions = {
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.Preserve, noLib: true, types: [], allowImportingTsExtensions: true,
  }
  const host = ts.createCompilerHost(options)
  const read = host.getSourceFile.bind(host)
  host.getSourceFile = (file, ...args) => sources.has(file) ? read(file, ...args) : undefined
  const program = ts.createProgram([...sources], options, host)
  const checker = program.getTypeChecker()
  const calls = new Map<ts.Symbol, Set<string>>()
  const factoryCalls = new Map<ts.Symbol, Set<string>>()
  const guards = new Map<ts.Symbol, { guard: string; factory: boolean }>()
  function bindingOf(target: ts.Expression) {
    const ref = checker.getSymbolAtLocation(ts.isPropertyAccessExpression(target) ? target.name : target)
    // A destructured shorthand property binds a new local name to the original guard.
    const binding = ref?.valueDeclaration
    if (binding && ts.isBindingElement(binding) && ts.isObjectBindingPattern(binding.parent)) {
      const property = binding.propertyName ?? binding.name
      if (ts.isIdentifier(property)) {
        const declaration = checker.getTypeAtLocation(binding.parent).getProperty(property.text)?.valueDeclaration
        if (declaration && ts.isShorthandPropertyAssignment(declaration)) {
          return checker.getShorthandAssignmentValueSymbol(declaration)
        }
      }
    }
    return ref && ref.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(ref) : ref
  }
  function record(map: Map<ts.Symbol, Set<string>>, symbol: ts.Symbol | undefined, path: string) {
    if (!symbol) return
    const paths = map.get(symbol) ?? new Set<string>()
    paths.add(path)
    map.set(symbol, paths)
  }
  for (const file of program.getSourceFiles()) {
    const path = relative(root, file.fileName)
    const test = unitTest(path)
    function visit(node: ts.Node) {
      if (ts.isFunctionLike(node) && node.type && ts.isTypePredicateNode(node.type) &&
          !node.type.assertsModifier && "body" in node && node.body) {
        const parent = node.parent
        const binding = ts.isVariableDeclaration(parent) ? parent :
          ts.isReturnStatement(parent) && ts.isBlock(parent.parent) && ts.isFunctionDeclaration(parent.parent.parent)
            ? parent.parent.parent : node
        const name = binding.name
        const symbol = name && checker.getSymbolAtLocation(name)
        if (!symbol) throw new Error(path + ": unnamed guard " + node.type.getText(file))
        guards.set(symbol, { guard: path + " " + symbol.name, factory: ts.isReturnStatement(parent) })
      }
      if (test && ts.isCallExpression(node)) {
        const target = node.expression
        const symbol = bindingOf(target)
        record(calls, symbol, path)
        // Creating a guard alone does not exercise its predicate.
        const variable = symbol?.valueDeclaration
        const result = variable && ts.isVariableDeclaration(variable) ? variable.initializer : target
        if (result && ts.isCallExpression(result)) record(factoryCalls, bindingOf(result.expression), path)
      }
      ts.forEachChild(node, visit)
    }
    visit(file)
  }
  return Array.from(guards, ([symbol, { guard, factory }]) => ({
    guard, tests: [...(factory ? factoryCalls : calls).get(symbol) ?? []],
  }))
}

if (import.meta.main) {
  const eslint = new ESLint({ cwd: root })
  const paths = process.argv.slice(2)
  const files = paths.length ? paths : execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard",
    "--", "apps", "packages", "scripts", ".github/scripts"], { cwd: root, encoding: "utf8" }).split("\0")
  const included: string[] = []
  for (const path of files) {
    if (/\.[cm]?tsx?$/u.test(path) && !path.startsWith("scripts/quality/fixtures/") && !await eslint.isPathIgnored(path)) {
      included.push(path)
    }
  }
  for (const { guard, tests } of guardCalls(included)) {
    if (!tests.length) {
      console.error("Untested type guard: " + guard)
      process.exitCode = 1
    } else console.log(guard + " -> " + tests.join(", "))
  }
}
