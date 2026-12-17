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

async function compareShell(): Promise<void> {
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
  const headerSearch = {
    button: headerButton.replace(/^/gm, " ".repeat(8)).replace("onClick={onSearch}", "onClick={() => { setSearchOpen(true) }}"),
    imports: headerImports.join("\n"),
  }
  for (const { path, names, omitted } of [
    { path: "src/App.tsx", names: ["AppShell"], omitted: [] },
    { path: "src/components/app-sidebar.tsx", names: ["AppSidebar", "AppSidebarFooter"], omitted: ["@/components/ui/toast"] },
  ]) {
    const prototypeText = await readFile(new URL(path, prototypeFolder), "utf8")
    const appText = await readFile(new URL(path, webFolder), "utf8")
    // Account for product routing data, the header search placed by the shell, the callback syntax and the sidebar's notification control.
    const reference = prototypeText
      .replace(" onHelp={() => setHelpOpen(true)}", " onHelp={() => { setHelpOpen(true) }}")
      .replace(" onSearch={() => setSearchOpen(true)} />", `>\n${headerSearch.button}\n            </AppHeader>`)
      .replace("reviewId={state.screen.reviewId}", "reviewId={state.screen.reviewId} {...(decisionId === undefined ? {} : { decisionId })}")
      .replace("<DecisionsScreen />", "<DecisionsScreen onOpenReview={openArchivedReview} />")
      .replace(/\n      <Button\n        variant="outline"[\s\S]+?\n      <\/Button>/, "")
      .replace("\n    </SidebarFooter>", "\n      <EnableNotifications />\n    </SidebarFooter>")
      .replace(/^/, path === "src/App.tsx" ? `${headerSearch.imports}\n` : "")
    const referenceFile = ts.createSourceFile(path, reference, ts.ScriptTarget.Latest)
    const appFile = ts.createSourceFile(path, appText, ts.ScriptTarget.Latest)
    const appRegistryImports = registryImports(appFile, [])
    if (path === "src/App.tsx") {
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
