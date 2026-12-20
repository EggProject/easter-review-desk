import { readFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import ts from "typescript"
import { isRecord } from "./golden.ts"

const webFolder = new URL("../../../../apps/web/", import.meta.url)
const prototypeFolder = new URL("../../../../docs/prototype/", import.meta.url)
const uiFolder = "src/components/ui/"
const diceComponents = ["compare-slider", "media-player"].map((name) => `${uiFolder}${name}.tsx`)
const shellComponents = ["sidebar", "breadcrumb", "separator", "scroll-area", "tooltip", "toggle-group"]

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
  for (const importer of pending) {
    const absolute = join(root, importer)
    const source = await readFile(absolute, "utf8")
    for (const { fileName: specifier, pos } of ts.preProcessFile(source, true, true).importedFiles) {
      if (!specifier.startsWith("@/") && !specifier.startsWith(".")) continue
      if (specifier.endsWith(".css")) continue
      const { resolvedModule } = ts.resolveModuleName(specifier, absolute, options, ts.sys)
      if (resolvedModule === undefined) throw new Error(`${importer} cannot resolve ${specifier}`)
      const imported = relative(root, resolvedModule.resolvedFileName)
      if (importer === "src/config.ts" && specifier === "../config.json") {
        expect(imported).toBe("config.json")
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
  return imports
}

function functionBody(file: ts.SourceFile, name: string): ts.Block {
  const declaration = file.statements.find(
    (node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === name
  )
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

function exactlyOne<T>(items: readonly T[], what: string): T {
  const [item, ...rest] = items
  if (item === undefined || rest.length > 0) throw new Error(`${what}: expected exactly one match, found ${String(items.length)}`)
  return item
}

function collect<T extends ts.Node>(root: ts.Node, guard: (node: ts.Node) => node is T): T[] {
  const found: T[] = []
  function visit(node: ts.Node): void {
    if (guard(node)) found.push(node)
    ts.forEachChild(node, visit)
  }
  visit(root)
  return found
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

// The one deliberate difference from the prototype shell (issue 83): the plain div inside the shell ScrollArea is
// the Base UI Content part with minWidth auto, so the scroll thumb follows late content growth.
function withScrollAreaContent(prototypeText: string): string {
  const file = ts.createSourceFile("src/App.tsx", prototypeText, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX)
  const scrollArea = exactlyOne(
    collect(functionBody(file, "AppShell"), (node): node is ts.JsxElement =>
      ts.isJsxElement(node) && node.openingElement.tagName.getText(file) === "ScrollArea"
    ),
    "the prototype AppShell ScrollArea"
  )
  const wrapper = exactlyOne(
    scrollArea.children.filter((node): node is ts.JsxElement | ts.JsxSelfClosingElement =>
      (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) &&
      (ts.isJsxElement(node) ? node.openingElement : node).tagName.getText(file) === "div"
    ),
    "the prototype AppShell ScrollArea inner div"
  )
  if (!ts.isJsxElement(wrapper)) throw new Error("the prototype AppShell ScrollArea inner div has no children")
  const { openingElement, closingElement } = wrapper
  const tag = `${scrollAreaAlias}.Content`
  const edits = [
    { start: closingElement.tagName.getStart(file), end: closingElement.tagName.getEnd(), text: tag },
    { start: openingElement.attributes.getEnd(), end: openingElement.attributes.getEnd(), text: ' style={{ minWidth: "auto" }}' },
    { start: openingElement.tagName.getStart(file), end: openingElement.tagName.getEnd(), text: tag },
  ]
  return edits.reduce((text, { start, end, text: replacement }) => text.slice(0, start) + replacement + text.slice(end), prototypeText)
}

export type SourceEdit = (source: "app" | "prototype", path: string, text: string) => string

export async function compareShell(edit?: SourceEdit): Promise<void> {
  const printer = ts.createPrinter({ removeComments: true })
  function registryImports(file: ts.SourceFile, excluded: string[]): string[] {
    return file.statements.filter(ts.isImportDeclaration).flatMap((node) => {
      const specifier = node.moduleSpecifier
      if (!ts.isStringLiteral(specifier) || !specifier.text.startsWith("@/components/ui/")) return []
      if (excluded.includes(specifier.text)) return []
      return printer.printNode(ts.EmitHint.Unspecified, node, file)
    }).sort()
  }
  const headerText = await readFile(new URL("src/components/app-header.tsx", prototypeFolder), "utf8")
  const headerButton = /^ {6}<Button variant="outline"[\s\S]+?^ {6}<\/Button>$/m.exec(headerText)?.[0]
  const headerImports = headerText.match(/^import \{ (?:Button|Kbd) \} from "@\/components\/ui\/(?:button|kbd)"$/gm)
  if (headerButton === undefined || headerImports?.length !== 2) throw new Error("the prototype app-header has no search button")
  const shortcut = exactlyOne(headerButton.match(/⌘[A-Z]/g) ?? [], "the prototype search shortcut")
  const settings = await readFile(new URL("config.json", webFolder), "utf8")
  const defaults: unknown = JSON.parse(edit?.("app", "config.json", settings) ?? settings)
  if (!isRecord(defaults) || !isRecord(defaults.keys) || typeof defaults.keys.palette !== "string") {
    throw new Error("config.json has no keys.palette string")
  }
  expect(`⌘${defaults.keys.palette.toUpperCase()}`, "keys.palette default matches the prototype search shortcut").toBe(shortcut)
  const batch = await readFile(new URL("src/components/review/batch/batch-detail.tsx", prototypeFolder), "utf8")
  for (const [action, handler] of [["accept", "onOk"], ["edit", "onEdit"]] as const) {
    const button = exactlyOne(batch.split("</Button>").filter(part => part.includes(`onClick={${handler}}`)), handler)
    const literal = /<Kbd[^>]*>\s*([A-Z])\s*<\/Kbd>/.exec(button)?.[1]
    const key = defaults.keys[action]
    if (!literal || typeof key !== "string") throw new Error(`Missing shortcut for ${action}`)
    expect(key.toUpperCase(), `keys.${action} default matches the prototype batch shortcut`).toBe(literal)
  }
  const headerSearch = {
    button: headerButton.replace(shortcut, "⌘{config.keys.palette.toUpperCase()}")
      .replace(/^/gm, " ".repeat(8)).replace("onClick={onSearch}", "onClick={() => { setSearchOpen(true) }}"),
    imports: headerImports.join("\n"),
  }
  for (const { path, names, omitted } of [
    { path: "src/App.tsx", names: ["AppShell"], omitted: [] },
    { path: "src/components/app-sidebar.tsx", names: ["AppSidebar", "AppSidebarFooter"], omitted: ["@/components/ui/toast"] },
  ]) {
    const prototypeSource = await readFile(new URL(path, prototypeFolder), "utf8")
    const appSource = await readFile(new URL(path, webFolder), "utf8")
    const prototypeText = edit === undefined ? prototypeSource : edit("prototype", path, prototypeSource)
    const appText = edit === undefined ? appSource : edit("app", path, appSource)
    // Account for product routing data, the header search placed by the shell, the callback syntax and the sidebar's notification control.
    const reference = prototypeText
      .replace(" onHelp={() => setHelpOpen(true)}", " onHelp={() => { setHelpOpen(true) }}")
      .replace(" onSearch={() => setSearchOpen(true)} />", `>\n${headerSearch.button}\n            </AppHeader>`)
      .replace("reviewId={state.screen.reviewId}", "reviewId={state.screen.reviewId} {...(decisionId === undefined ? {} : { decisionId })}")
      .replace("<DecisionsScreen />", "<DecisionsScreen onOpenReview={openArchivedReview} />")
      .replace(/\n      <Button\n        variant="outline"[\s\S]+?\n      <\/Button>/, "")
      .replace("\n    </SidebarFooter>", "\n      <EnableNotifications />\n    </SidebarFooter>")
      .replace(/^/, path === "src/App.tsx" ? `${headerSearch.imports}\n` : "")
    const referenceFile = ts.createSourceFile(path, path === "src/App.tsx" ? withScrollAreaContent(reference) : reference, ts.ScriptTarget.Latest)
    const appFile = ts.createSourceFile(path, appText, ts.ScriptTarget.Latest)
    const appRegistryImports = registryImports(appFile, [])
    if (path === "src/App.tsx") {
      expect(importsScrollAreaPrimitive(appFile), `${path} imports ScrollArea as ${scrollAreaAlias} from ${scrollAreaModule}`).toBe(true)
      expect(screenSelection(appFile, printer), `${path} screen selection`).toEqual(screenSelection(referenceFile, printer))
      const providersPath = "src/components/app-providers.tsx"
      const providersText = await readFile(new URL(providersPath, webFolder), "utf8")
      const providersFile = ts.createSourceFile(providersPath, providersText, ts.ScriptTarget.Latest)
      appRegistryImports.push(...registryImports(providersFile, []))
    }
    expect(appRegistryImports.sort(), `${path} registry imports`).toEqual(registryImports(referenceFile, omitted))
    for (const name of names) {
      expect(printer.printNode(ts.EmitHint.Expression, returnedJsx(appFile, name), appFile), `${path} ${name}`)
        .toBe(printer.printNode(ts.EmitHint.Expression, returnedJsx(referenceFile, name), referenceFile))
    }
  }
}

export async function verifyProvenance(): Promise<string[]> {
  const config: unknown = JSON.parse(await readFile(new URL("components.json", webFolder), "utf8"))
  if (!isRecord(config) || !isRecord(config.registries)) throw new Error("components.json has no registries")
  expect(config.style).toBe("base-nova")
  expect(config.registries["@diceui"]).toBe("https://diceui.com/r/{style}/{name}.json")
  const referenceConfig: unknown = JSON.parse(await readFile(new URL("components.json", prototypeFolder), "utf8"))
  expect(config).toEqual(referenceConfig)
  await compareShell()

  const imports = await traceImports()
  for (const name of shellComponents) {
    expect(imports.has(`${uiFolder}${name}.tsx`), `the application does not import ${name}`).toBe(true)
  }
  const resolvedCopies = [...imports.keys()].filter((path) => path.startsWith(uiFolder) || path === "src/hooks/use-mobile.ts")
  expect(resolvedCopies).toContain("src/hooks/use-mobile.ts")
  for (const path of new Set([...resolvedCopies, ...diceComponents])) {
    const product = await readFile(new URL(path, webFolder), "utf8")
    const prototype = await readFile(new URL(path, prototypeFolder), "utf8")
    expect(product, path).toBe(prototype)
    if (shellComponents.some((name) => path === `${uiFolder}${name}.tsx`)) {
      expect(product).toMatch(/className/)
      expect(product).toMatch(/(?:\bflex|bg-|text-|size-|rounded-)/)
    }
  }

  return [
    "apps/web/components.json matches docs/prototype/components.json (base-nova, @diceui)",
    "apps/web/src/App.tsx and apps/web/src/components/app-sidebar.tsx match the approved sidebar-07 shell composition in docs/prototype",
    ...resolvedCopies.sort().map((path) => `apps/web/${path}, imported by ${String(imports.get(path))}, matches docs/prototype/${path}`),
    ...diceComponents.map((path) => `apps/web/${path} matches docs/prototype/${path} from the @diceui registry`),
  ]
}
