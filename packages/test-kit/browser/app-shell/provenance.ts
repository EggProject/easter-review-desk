import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import ts from "typescript"
import sources from "../../goldens/app-shell/sources.json" with { type: "json" }
import { isRecord } from "./golden.ts"

const webFolder = new URL("../../../../apps/web/", import.meta.url)
const settingsPath = "@easter-review-desk/review-state/config.json"
const guardPath = "@easter-review-desk/review-state/lib/media-player-guards"
const uiFolder = "src/components/ui/"
const registrySources = ["checkbox", "compare-slider", "media-player", "spinner"].map((name) => `${uiFolder}${name}.tsx`)
const shellComponents = ["sidebar", "breadcrumb", "separator", "scroll-area", "tooltip", "toggle-group", "field", "select"]
const logoComponent = "src/components/review-desk-logo.tsx"
const logoAssets = ["logo.svg", "logo-inverse.svg", "mark.svg"].map(file => "@easter-review-desk/theme-boot/assets/" + file)
const mobileHook = "@easter-review-desk/theme-preferences/hooks/use-mobile"

async function traceImports(): Promise<Map<string, string>> {
  const root = fileURLToPath(webFolder)
  const { options, errors } = ts.parseJsonConfigFileContent(
    ts.readConfigFile(join(root, "tsconfig.json"), (path) => ts.sys.readFile(path)).config,
    ts.sys,
    root
  )
  expect(errors.map((error) => error.messageText)).toEqual([])
  const imports = new Map<string, string>()
  const pending = new Set(["src/main.tsx"])
  const decoder = "@easter-review-desk/review-state/config"
  let foundSettings = false
  let foundWebSettings = false
  for (const importer of pending) {
    const absolute = importer === decoder ? fileURLToPath(import.meta.resolve(decoder)) : join(root, importer)
    const source = await readFile(absolute, "utf8")
    for (const { fileName: specifier, pos } of ts.preProcessFile(source, true, true).importedFiles) {
      if (specifier === decoder) {
        pending.add(decoder)
        continue
      }
      // Vite resolves these three SVG imports. TypeScript only knows their ambient module type.
      if (importer === logoComponent && logoAssets.includes(specifier)) {
        await readFile(new URL(import.meta.resolve(specifier)))
        imports.set(specifier, importer)
        continue
      }
      if (specifier === mobileHook) {
        imports.set(specifier, importer)
        continue
      }
      if (!specifier.startsWith("@/") && !specifier.startsWith(".")) continue
      if (specifier.endsWith(".css")) continue
      const { resolvedModule } = ts.resolveModuleName(specifier, absolute, options, ts.sys)
      if (resolvedModule === undefined) throw new Error(`${importer} cannot resolve ${specifier}`)
      const imported = relative(root, resolvedModule.resolvedFileName)
      if ((importer === decoder || importer === "src/config.ts") && specifier === "../config.json") {
        if (importer === decoder) {
          expect(resolvedModule.resolvedFileName).toBe(fileURLToPath(import.meta.resolve(settingsPath)))
          foundSettings = true
        } else {
          expect(imported).toBe("config.json")
          foundWebSettings = true
        }
        expect(resolvedModule.extension).toBe(ts.Extension.Json)
        const settings: unknown = JSON.parse(await readFile(resolvedModule.resolvedFileName, "utf8"))
        expect(isRecord(settings)).toBe(true)
        continue
      }
      if (!imported.startsWith("src/")) throw new Error(`${importer} resolves ${specifier} outside src`)
      const location = `${importer}:${String(source.slice(0, pos).split("\n").length)}`
      if (!imports.has(imported)) imports.set(imported, location)
      pending.add(imported)
    }
  }
  expect(foundWebSettings, "the application reads its web settings").toBe(true)
  expect(foundSettings, "the application reads the public review settings").toBe(true)
  return imports
}

function functionBody(file: ts.SourceFile, name: string): ts.Block {
  const declaration = file.statements.filter(ts.isFunctionDeclaration).find((node) => node.name?.text === name)
  if (declaration?.body === undefined) throw new Error(`${file.fileName} has no function body in ${name}`)
  return declaration.body
}

function returnedJsx(file: ts.SourceFile, name: string): ts.JsxElement {
  const statement = functionBody(file, name).statements.find(ts.isReturnStatement)
  const expression = statement?.expression
  const jsx = expression && ts.isParenthesizedExpression(expression) ? expression.expression : expression
  if (!jsx || !ts.isJsxElement(jsx)) throw new Error(`${file.fileName} has no JSX return in ${name}`)
  return jsx
}

function screenSelection(file: ts.SourceFile, printer: ts.Printer): string[] {
  return functionBody(file, "AppShell").statements.filter((statement) =>
    ts.isIfStatement(statement) || (
      ts.isVariableStatement(statement) && statement.declarationList.declarations.some(({ name }) =>
        name.getText(file) === "screen" || name.getText(file) === "{ state }"
      )
    )
  ).map((statement) => printer.printNode(ts.EmitHint.Unspecified, statement, file))
}

const scrollAreaModule = "@base-ui/react/scroll-area"
const scrollAreaAlias = "ScrollAreaPrimitive"

function importsScrollAreaPrimitive(file: ts.SourceFile): boolean {
  return file.statements.filter(ts.isImportDeclaration).some(({ moduleSpecifier, importClause }) => {
    const bindings = importClause?.namedBindings
    return ts.isStringLiteral(moduleSpecifier) && moduleSpecifier.text === scrollAreaModule &&
      importClause?.phaseModifier === undefined && bindings !== undefined && ts.isNamedImports(bindings) &&
      bindings.elements.some(({ propertyName, name, isTypeOnly }) => !isTypeOnly && propertyName?.text === "ScrollArea" && name.text === scrollAreaAlias)
  })
}

export type SourceEdit = (path: string, text: string) => string

// Hash complete registry files. For the shell, keep the same scope as the
// visual checks by comparing its rendered JSX and the statements selecting it.
const approved: Readonly<Record<string, string>> = sources

function compareSource(name: string, text: string) {
  expect(createHash("sha256").update(text).digest("hex"), name).toBe(approved[name])
}

async function sourceText(path: string, edit?: SourceEdit) {
  const url = path === settingsPath || path === guardPath || path === mobileHook ? new URL(import.meta.resolve(path)) : new URL(path, webFolder)
  const text = await readFile(url, "utf8")
  return edit?.(path, text) ?? text
}

export async function compareShell(edit?: SourceEdit): Promise<void> {
  const printer = ts.createPrinter({ removeComments: true })
  function registryImports(file: ts.SourceFile): string[] {
    return file.statements.filter(ts.isImportDeclaration).flatMap((node) => {
      const specifier = node.moduleSpecifier
      if (!ts.isStringLiteral(specifier) || !specifier.text.startsWith("@/components/ui/")) return []
      return printer.printNode(ts.EmitHint.Unspecified, node, file)
    }).sort()
  }
  const defaults: unknown = JSON.parse(await sourceText(settingsPath, edit))
  if (!isRecord(defaults) || !isRecord(defaults.keys)) throw new Error("config.json has no keys")
  for (const [action, key] of Object.entries({ palette: "k", accept: "a", edit: "x" })) {
    expect(defaults.keys[action], `keys.${action} default`).toBe(key)
  }
  for (const { path, names } of [
    { path: "src/App.tsx", names: ["AppShell"] },
    { path: "src/components/app-sidebar.tsx", names: ["AppSidebar", "AppSidebarFooter"] },
  ]) {
    const file = ts.createSourceFile(path, await sourceText(path, edit), ts.ScriptTarget.Latest)
    const imports = registryImports(file)
    if (path === "src/App.tsx") {
      expect(importsScrollAreaPrimitive(file), `${path} imports ScrollArea as ${scrollAreaAlias} from ${scrollAreaModule}`).toBe(true)
      compareSource(`${path} screen selection`, JSON.stringify(screenSelection(file, printer)))
      const providers = "src/components/app-providers.tsx"
      imports.push(...registryImports(ts.createSourceFile(providers, await sourceText(providers, edit), ts.ScriptTarget.Latest)))
    }
    compareSource(`${path} registry imports`, JSON.stringify(imports.sort()))
    for (const name of names) {
      compareSource(`${path} ${name}`, printer.printNode(ts.EmitHint.Expression, returnedJsx(file, name), file))
    }
  }
}

const toastPath = uiFolder + "toast.tsx"

export async function compareRegistrySource(path: string, edit?: SourceEdit) {
  const product = await sourceText(path, edit)
  compareSource(path, product)
  if (shellComponents.some((name) => path === `${uiFolder}${name}.tsx`)) {
    expect(product).toMatch(/className/)
    expect(product).toMatch(/(?:\bflex|bg-|text-|size-|rounded-)/)
  }
}

export async function verifyProvenance(): Promise<string[]> {
  const config: unknown = JSON.parse(await readFile(new URL("components.json", webFolder), "utf8"))
  if (!isRecord(config) || !isRecord(config.registries)) throw new Error("components.json has no registries")
  expect(config.style).toBe("base-nova")
  expect(config.registries["@diceui"]).toBe("https://diceui.com/r/{style}/{name}.json")
  compareSource("components.json", JSON.stringify(config))
  await compareShell()

  const imports = await traceImports()
  expect(imports.has(logoComponent), "the sidebar uses the shared Review Desk logo").toBe(true)
  expect(imports.has("src/components/theme-switcher.tsx"), "the sidebar uses the preference controls").toBe(true)
  for (const name of shellComponents) {
    expect(imports.has(`${uiFolder}${name}.tsx`), `the application does not import ${name}`).toBe(true)
  }
  const resolvedCopies = [...imports.keys()].filter((path) => path.startsWith(uiFolder) || path === mobileHook)
  for (const asset of logoAssets) expect(imports.get(asset)).toBe(logoComponent)
  expect(resolvedCopies).toContain(mobileHook)
  expect(resolvedCopies).toContain(toastPath)
  const controls = new Set([...resolvedCopies, ...registrySources, guardPath])
  for (const path of controls) await compareRegistrySource(path)

  return [
    "apps/web/components.json uses the approved base-nova and @diceui registries",
    "The shell and sidebar match the approved markup, imports, shortcuts and screen selection",
    ...[...controls].sort().map((path) => `${path === guardPath || path === mobileHook ? path : "apps/web/" + path} matches its approved source`),
  ]
}
