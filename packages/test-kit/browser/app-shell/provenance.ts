import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import ts from "typescript"
import { isRecord } from "./golden.ts"

const webFolder = new URL("../../../../apps/web/", import.meta.url)
const prototypeFolder = new URL("../../../../docs/prototype/", import.meta.url)
const uiFolder = "src/components/ui/"
const registrySources = ["checkbox", "compare-slider", "media-player", "spinner"].map((name) => `${uiFolder}${name}.tsx`)
const shellComponents = ["sidebar", "breadcrumb", "separator", "scroll-area", "tooltip", "toggle-group", "field", "select"]
const logoComponent = "src/components/review-desk-logo.tsx"
const logoAssets = ["../assets/logo.svg", "../assets/logo-inverse.svg", "../assets/mark.svg"]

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
      // Vite resolves these three SVG imports. TypeScript only knows their ambient module type.
      if (importer === logoComponent && logoAssets.includes(specifier)) {
        await readFile(new URL(specifier, new URL(importer, webFolder)))
        continue
      }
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
    collect(functionBody(file, "AppShell"), ts.isJsxElement).filter((node) =>
      node.openingElement.tagName.getText(file) === "ScrollArea"
    ),
    "the prototype AppShell ScrollArea"
  )
  const wrapper = exactlyOne(
    scrollArea.children.filter((node) =>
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

const prototypeLogo = `<div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
          <ClipboardCheck />
          <span className="group-data-[collapsible=icon]:hidden">
            Review Desk
          </span>
        </div>`

const approvedLogo = `<div role="img" aria-label={t("brand", { ns: "common" })} className="flex items-center group-data-[collapsible=icon]:justify-center">
          <ReviewDeskLogo variant="wordmark" className="h-6 group-data-[collapsible=icon]:hidden" />
          <ReviewDeskLogo variant="mark" className="hidden size-6 group-data-[collapsible=icon]:block" />
        </div>`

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
    button: headerButton.replace('Keresés{" "}', '{t("navigation.search")}{" "}')
      .replace(shortcut, "⌘{config.keys.palette.toUpperCase()}")
      .replace(/^/gm, " ".repeat(8)).replace("onClick={onSearch}", "onClick={() => { setSearchOpen(true) }}"),
    imports: headerImports.join("\n"),
  }
  for (const { path, names, omitted } of [
    { path: "src/App.tsx", names: ["AppShell"], omitted: [] },
    { path: "src/components/app-sidebar.tsx", names: ["AppSidebar", "AppSidebarFooter"],
      omitted: ["@/components/ui/toast", "@/components/ui/toggle-group"] },
  ]) {
    const prototypeSource = await readFile(new URL(path, prototypeFolder), "utf8")
    const appSource = await readFile(new URL(path, webFolder), "utf8")
    const prototypeText = edit === undefined ? prototypeSource : edit("prototype", path, prototypeSource)
    const appText = edit === undefined ? appSource : edit("app", path, appSource)
    // Account for product routing data, the header search placed by the shell, the callback syntax and the sidebar's notification control.
    const reference = (path === "src/components/app-sidebar.tsx" ? prototypeText.replace(prototypeLogo, approvedLogo)
      .replace("{state.sessions.length} session küld tételt",
        '<Trans ns="web" i18nKey="navigation.sessions" count={state.sessions.length} components={{ part: <Fragment /> }} />')
      .replaceAll('="Oldalsáv nyitása és zárása"', '={t("navigation.toggleSidebar")}')
      .replace("Billentyűk", '{t("navigation.keys.title")}')
      .replace(/<ToggleGroup\n        aria-label="Téma"[\s\S]+?<\/ToggleGroup>/, "<ThemeSwitcher />") : prototypeText)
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

// Apply the approved theme and shared-control changes to the registry source.
// Every other class, prop and line of behaviour must match byte for byte.
function themedSource(path: string, source: string): string {
  switch (path.slice(uiFolder.length)) {
    case "alert.tsx":
      return source.replace("        destructive:", [
        '        danger: "bg-danger-bg text-danger-fg *:data-[slot=alert-description]:text-current",',
        "        warning:",
        '          "border-warning bg-warning-bg text-warning-fg *:data-[slot=alert-description]:text-current",',
        "        destructive:",
      ].join("\n"))
    case "alert-dialog.tsx":
    case "dialog.tsx":
    case "sheet.tsx":
      return source.replace("bg-black/10", "bg-overlay")
    case "badge.tsx":
      return source.replace('"text-primary ', '"text-primary-text ')
    case "button.tsx":
      return source
        .replace("hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]", "hover:bg-secondary-hover")
        .replace('"text-primary ', '"text-primary-text ')
        .replaceAll("rounded-[min(var(--radius-md),10px)]", "rounded-(--corner-control-xs)")
        .replaceAll("rounded-[min(var(--radius-md),12px)]", "rounded-(--corner-control-sm)")
    case "field.tsx":
      return source
        .replace('from "@/components/ui/label"', 'from "./label"')
        .replace('from "@/components/ui/separator"', 'from "./separator"')
        .replace("[&>a:hover]:text-primary", "[&>a:hover]:text-primary-text")
    case "empty.tsx":
    case "item.tsx":
      return source.replace("[&>a:hover]:text-primary", "[&>a:hover]:text-primary-text")
    case "checkbox.tsx":
      return source.replace("rounded-[4px]", "rounded-(--corner-checkbox)")
    case "tooltip.tsx":
      return source.replace("rounded-[2px]", "rounded-(--corner-arrow)")
    case "input-group.tsx":
      return source
        .replace("rounded-[calc(var(--radius)-5px)]", "rounded-(--corner-key)")
        .replaceAll("rounded-[calc(var(--radius)-3px)]", "rounded-(--corner-input-action)")
    case "slider.tsx":
      return source.replace("bg-white", "bg-slider-thumb")
    case "select.tsx":
      return source
        .replace("rounded-[min(var(--radius-md),10px)]", "rounded-(--corner-control-xs)")
        .replace("      <SelectPrimitive.Icon\n        render={\n          <ChevronDownIcon",
          "      <SelectPrimitive.Icon>\n        <ChevronDownIcon")
        .replace("        }\n      />\n    </SelectPrimitive.Trigger>",
          "      </SelectPrimitive.Icon>\n    </SelectPrimitive.Trigger>")
    case "toggle-group.tsx":
      return source.replace("rounded-[min(var(--radius-md),10px)]", "rounded-(--corner-control-xs)")
    case "toggle.tsx":
      return source
        .replace("rounded-[min(var(--radius-md),12px)]", "rounded-(--corner-control-sm)")
        .replace('        outline: "border border-input', [
          '        segment: "hover:bg-background aria-pressed:bg-card aria-pressed:text-card-foreground aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-input",',
          '        outline: "border border-input',
        ].join("\n"))
    case "media-player.tsx":
      return source
        .replace('className={cn("relative isolate', 'data-mode="dark"\n          className={cn("relative isolate')
        .replace("bg-black/70 dark", "bg-video-cue")
        .replace('data-slot="media-player-controls"', 'data-slot="media-player-controls"\n        data-mode="dark"')
        .replace(" dark @container/media-player-controls", " @container/media-player-controls")
        .replace("from-black/80", "from-video-scrim")
        .replace('text-primary"', 'text-primary-text"')
        .replace("bg-black/80", "bg-video-scrim")
        .replaceAll("text-white", "text-video-foreground")
        .replaceAll("bg-black/40", "bg-video-indicator")
        .replace("bg-white/30", "bg-video-track")
        .replace("before:bg-white", "before:bg-video-track-fill")
        .replace("bg-zinc-500", "bg-video-volume")
        .replace('className={cn("min-w-(--radix-dropdown-menu-trigger-width) dark")}',
          'data-mode="dark"\n        className="min-w-(--radix-dropdown-menu-trigger-width)"')
        .replace('className={cn("w-56 dark")}', 'data-mode="dark"\n        className="w-56"')
        .replace('className={cn("dark")}', 'data-mode="dark"')
        .replace("bg-black/85", "bg-video-shortcuts")
    default:
      return source
  }
}

const translationImport = 'import { useTranslation } from "@easter-review-desk/i18n/runtime"'
const translationHook = '  const { t } = useTranslation("web")'

// Apply the translation hook only to the named components in the reference.
function withTranslations(source: string, ...components: string[]) {
  const file = ts.createSourceFile("component.tsx", source, ts.ScriptTarget.Latest)
  const offsets = components.map(name => functionBody(file, name).getStart(file) + 1)
  for (const offset of offsets.sort((a, b) => b - a)) {
    source = source.slice(0, offset) + "\n" + translationHook + source.slice(offset)
  }
  return source.replace("import ", translationImport + "\nimport ")
}

function translatedSource(path: string, source: string): string {
  switch (path.slice(uiFolder.length)) {
    case "breadcrumb.tsx":
      return withTranslations(source, "Breadcrumb", "BreadcrumbEllipsis")
        .replace('aria-label="breadcrumb"', 'aria-label={t("ui.breadcrumb")}')
        .replace(">More</span>", '>{t("ui.more")}</span>')
    case "command.tsx":
      return withTranslations(source, "CommandDialog", "CommandList")
        .replace("function Command(", 'const COMMAND_SLOT: "command" = "command"\n\nfunction Command(')
        .replace('data-slot="command"', "data-slot={COMMAND_SLOT}")
        .replace('data-slot="command-list"', 'data-slot="command-list"\n      label={t("ui.suggestions")}')
        .replace('title = "Command Palette",', "title,")
        .replace('description = "Search for a command to run...",', "description,")
        .replace("<DialogTitle>{title}", '<DialogTitle>{title ?? t("ui.palette")}')
        .replace("<DialogDescription>{description}", '<DialogDescription>{description ?? t("ui.commandSearch")}')
    case "dialog.tsx":
      return withTranslations(source, "DialogContent", "DialogFooter")
        .replace(">Close</span>", '>{t("ui.close")}</span>')
        .replace("\n          Close\n", '\n          {t("ui.close")}\n')
    case "sheet.tsx":
      return withTranslations(source, "SheetContent").replace(">Close</span>", '>{t("ui.close")}</span>')
    case "item.tsx":
      return source.replace("function ItemGroup(", 'const ITEM_SLOT: "item" = "item"\n\nfunction ItemGroup(')
        .replace('slot: "item",', "slot: ITEM_SLOT,")
    case "sidebar.tsx":
      return withTranslations(source, "Sidebar", "SidebarTrigger", "SidebarRail")
        .replace("const SIDEBAR_COOKIE_NAME", 'const SIDEBAR_SLOT: "sidebar" = "sidebar"\nconst SIDEBAR_COOKIE_NAME')
        .replaceAll('data-sidebar="sidebar"', "data-sidebar={SIDEBAR_SLOT}")
        .replaceAll('data-slot="sidebar"', "data-slot={SIDEBAR_SLOT}")
        .replace(">Sidebar</SheetTitle>", '>{t("ui.sidebar")}</SheetTitle>')
        .replace(">Displays the mobile sidebar.</SheetDescription>", '>{t("ui.mobileSidebar")}</SheetDescription>')
        .replace(">Toggle Sidebar</span>", '>{t("ui.toggleSidebar")}</span>')
        .replaceAll('="Toggle Sidebar"', '={t("ui.toggleSidebar")}')
    case "progress.tsx":
      return source.replace("function Progress(", 'const PROGRESS_SLOT: "progress" = "progress"\n\nfunction Progress(')
        .replace('data-slot="progress"', "data-slot={PROGRESS_SLOT}")
    case "slider.tsx":
      return source.replace("function Slider(", 'const SLIDER_SLOT: "slider" = "slider"\n\nfunction Slider(')
        .replace('data-slot="slider"', "data-slot={SLIDER_SLOT}")
    case "spinner.tsx":
      return withTranslations(source, "Spinner").replace('aria-label="Loading"', 'aria-label={t("ui.loading")}')
    default:
      return source
  }
}

// Pin each moved block independently and compare every byte around it.
function playerSections(path: string, source: string, startMarker: string, endMarker: string, digest: string) {
  const start = source.indexOf(startMarker)
  const end = source.indexOf(endMarker)
  expect(start, path).toBeGreaterThanOrEqual(0)
  expect(end, path).toBeGreaterThan(start)
  expect(createHash("sha256").update(source.slice(start, end)).digest("hex"), path).toBe(digest)
  return [source.slice(0, start), source.slice(end)] as const
}

function comparePlayer(path: string, reference: string, product: string) {
  const shortcutEnd = "interface MediaPlayerShortcutsItemProps {"
  const [before, after] = playerSections(path, reference, "interface ShortcutItem {", shortcutEnd,
    "e33bf48bdafc3acfae38453aaecb81356cbb2350496f9e14081e8f700c078f1c")
  const [appBefore, appAfter] = playerSections(path, product, "interface MediaPlayerShortcutsProps ", shortcutEnd,
    "fec082682ae09ebef91d8aa88dcb6160f3cfcc4f0497bdd97585bb9cef2b1079")
  const [controls, hotkeys] = playerSections(path, before, "function isRecord(", "function MediaPlayerHotkeys(",
    "0016432fd1b6eb8d68404da503a5ff8e22491faabfbb94e63b3907323aa9f42e")
  const [shortcuts, resolution] = playerSections(path, hotkeys, "interface AutoResolutionSource {", "function applyMaxAutoResolution(",
    "72cf43d30cb8747ba9d7c3e2c3f3a6dd5c59c391630c47d9630ed210fb59bc6a")
  const hook = translationHook + ";"
  const translated = (controls + shortcuts + resolution)
    .replace("import { useDirection }", [
      "import {",
      "  hasAutoResolutionSource,",
      "  isFraction,",
      "  isPositiveNumber,",
      "  isRecord,",
      '} from "@/lib/media-player-guards";',
      "import { useDirection }",
    ].join("\n"))
    .replace("  const contextDir = useDirection();", '  const { i18n } = useTranslation("web");\n$&')
    .replace("<StatusAnnouncer className=", [
      "{/* Video.js keeps the previous announcement in state until the next event. */}",
      "          <StatusAnnouncer key={i18n.language} className=",
    ].join("\n"))
    .replace("import ", translationImport + ";\nimport ")
    .replace("  useTranslator,\n", "")
    .replace("const SEEK_STEP_SHORT", 'const PLAY_PAUSE_KEY: "k" = "k";\nconst SEEK_STEP_SHORT')
    .replace('keys="k"', "keys={PLAY_PAUSE_KEY}")
    .replace("  const t = useTranslator();", hook)
    .replace('t("indicators.nextFrame", { default: "Next frame" })', 't("video.nextFrame")')
    .replace('t("indicators.previousFrame", { default: "Previous frame" })', 't("video.previousFrame")')
    .replace('t("indicators.nextChapter", { default: "Next chapter" })', 't("video.nextChapter")')
    .replace('t("indicators.previousChapter", {\n                default: "Previous chapter",\n              })', 't("video.previousChapter")')
    .replace('useMediaPlayerContext("MediaPlayerPlaybackSpeed");', '$&\n' + hook)
    .replace('  const settingsLabel = useTranslator()("menu.settings", {\n    default: "Settings",\n  });',
      hook + '\n  const settingsLabel = t("video.settings");')
    .replace('  const loopLabel = useTranslator()("buttons.loop", { default: "Loop" });',
      hook + '\n  const loopLabel = t("video.loop");')
    .replace('  const downloadLabel = useTranslator()("buttons.download", {\n    default: "Download",\n  });',
      hook + '\n  const downloadLabel = t("video.download");')
    .replace('aria-label={`${playbackRate.label}, ${playbackRate.selectedLabel}`}',
      'aria-label={t("video.selectedOption", { label: playbackRate.label, selected: playbackRate.selectedLabel })}')
    .replace('aria-label={`${group.label}, ${group.selectedLabel}`}',
      'aria-label={t("video.selectedOption", { label: group.label, selected: group.selectedLabel })}')
  expect(appBefore, path).toBe(translated)
  expect(appAfter, path).toBe(after
    .replace("items.indexOf(document.activeElement as HTMLElement)", "items.findIndex((item) => item === document.activeElement)")
    .replace("  MediaPlayerShortcuts,\n", "  MediaPlayerShortcuts,\n  MediaPlayerShortcutsContent,\n"))
}

const toastPath = uiFolder + "toast.tsx"

export async function compareRegistrySource(path: string, edit?: SourceEdit) {
  const appSource = await readFile(new URL(path, webFolder), "utf8")
  const referenceSource = await readFile(new URL(path, prototypeFolder), "utf8")
  const product = edit?.("app", path, appSource) ?? appSource
  const prototype = edit?.("prototype", path, referenceSource) ?? referenceSource
  if (path === toastPath) {
    // The approved Sonner adapter replaced Base UI's toast. Pin both independent files.
    expect(createHash("sha256").update(prototype).digest("hex"), "prototype " + path)
      .toBe("fb50dcbe7169b287fb8bd218324e8914f38e59c5a0e9874059e5c67720a57018")
    expect(createHash("sha256").update(product).digest("hex"), "app " + path)
      .toBe("4997a8ce191b911c080dd0478fe7daee6ee437b7e83ffa26e09757141403a9a5")
  } else if (path === uiFolder + "media-player.tsx") {
    comparePlayer(path, themedSource(path, prototype), product)
    const guards = await readFile(new URL("src/lib/media-player-guards.ts", webFolder))
    expect(createHash("sha256").update(guards).digest("hex"), path)
      .toBe("00ddc8439a27884633a18074ac24ddcf7e5a8859cc975148fc2d08da85f0d69b")
  } else {
    expect(product, path).toBe(translatedSource(path, themedSource(path, prototype)))
  }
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
  const referenceConfig: unknown = JSON.parse(await readFile(new URL("components.json", prototypeFolder), "utf8"))
  expect(config).toEqual(referenceConfig)
  await compareShell()

  const imports = await traceImports()
  expect(imports.has(logoComponent), "the sidebar uses the shared Review Desk logo").toBe(true)
  expect(imports.has("src/components/theme-switcher.tsx"), "the sidebar uses the preference controls").toBe(true)
  for (const name of shellComponents) {
    expect(imports.has(`${uiFolder}${name}.tsx`), `the application does not import ${name}`).toBe(true)
  }
  const resolvedCopies = [...imports.keys()].filter((path) => path.startsWith(uiFolder) || path === "src/hooks/use-mobile.ts")
  expect(resolvedCopies).toContain("src/hooks/use-mobile.ts")
  expect(resolvedCopies).toContain(toastPath)
  for (const path of new Set([...resolvedCopies, ...registrySources])) {
    await compareRegistrySource(path)
  }

  return [
    "apps/web/components.json matches docs/prototype/components.json (base-nova, @diceui)",
    "apps/web/src/App.tsx and apps/web/src/components/app-sidebar.tsx match the approved sidebar-07 shell with the Review Desk logo",
    ...resolvedCopies.sort().map((path) => path === toastPath
      ? `apps/web/${path} and docs/prototype/${path} match the approved Sonner adapter and Base UI source respectively`
      : `apps/web/${path}, imported by ${String(imports.get(path))}, matches the themed source from docs/prototype/${path}`),
    ...registrySources.map((path) => `apps/web/${path} matches the themed source from docs/prototype/${path}`),
  ]
}
