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

function returnedJsx(file: ts.SourceFile, name: string): ts.JsxElement {
  const declaration = file.statements.find(
    (node): node is ts.FunctionDeclaration => ts.isFunctionDeclaration(node) && node.name?.text === name
  )
  const statement = declaration?.body?.statements.find(ts.isReturnStatement)
  const expression = statement?.expression
  const jsx = expression && ts.isParenthesizedExpression(expression) ? expression.expression : expression
  if (!jsx || !ts.isJsxElement(jsx)) throw new Error(`${file.fileName} has no JSX return in ${name}`)
  return jsx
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
  for (const { path, names, omitted } of [
    { path: "src/App.tsx", names: ["AppShell"], omitted: [] },
    { path: "src/components/app-sidebar.tsx", names: ["AppSidebar", "AppSidebarFooter"], omitted: ["@/components/ui/button", "@/components/ui/toast"] },
  ]) {
    const prototypeText = await readFile(new URL(path, prototypeFolder), "utf8")
    const appText = await readFile(new URL(path, webFolder), "utf8")
    // The port serves the queue and theme controls and keeps the notification permission action at the foot of the sidebar in place of the prototype's demo controls. The prototype also owns other screens.
    const reference = prototypeText
      .replace(/ onHelp=\{(?:\(\) => setHelpOpen\(true\)|onHelp)\}/g, "")
      .replace(" onSearch={() => setSearchOpen(true)}", "")
      .replace("{screen}", '{state.screen.name === "inbox" && <InboxScreen />}')
      .replace(/\n      <(?:CommandPalette|KeyboardHelp) [^\n]+ \/>/g, "")
      .replace(/\n      <Button variant="ghost"[\s\S]+?(?=\n    <\/SidebarFooter>)/, "")
      .replace("\n    </SidebarFooter>", "\n      <EnableNotifications />\n    </SidebarFooter>")
    const referenceFile = ts.createSourceFile(path, reference, ts.ScriptTarget.Latest)
    const appFile = ts.createSourceFile(path, appText, ts.ScriptTarget.Latest)
    expect(registryImports(appFile, []), `${path} registry imports`).toEqual(registryImports(referenceFile, omitted))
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
