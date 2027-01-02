import { isColor } from "@easter-review-desk/mark-drawing/palette"
import { readdirSync, readFileSync } from "node:fs"
import { join, relative, sep } from "node:path"
import colors from "tailwindcss/colors"
import ts from "typescript"

// CSS Color 4 named colours, excluding transparent and currentColor.
const names = `
aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood
cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod
darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon
darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue
dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod
gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen
lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink
lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime
limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen
mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose
moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen
paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red
rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue
slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white
whitesmoke yellow yellowgreen
`.trim().split(/\s+/)

// Include new scales from the installed Tailwind, regardless of utility, variant or opacity.
const palette = Object.entries(colors).flatMap(([name, value]) => typeof value === "string"
  ? ["inherit", "current", "transparent"].includes(name) ? [] : [name]
  : [name + "-(?:" + Object.keys(value).join("|") + ")"])

const utility = new RegExp(
  String.raw`(?<![a-z0-9-])(?:--color|[a-z][a-z-]*)-(?:${palette.join("|")})(?![a-z0-9-])(?:\/(?:\[[^\]]+\]|\([^)]+\)|[\d.]+))?!?`,
  "gi",
)

const colour = new RegExp([
  String.raw`#(?:[\da-f]{3,4}|[\da-f]{6}(?:[\da-f]{2})?)(?![a-z0-9-])`,
  String.raw`(?<![a-z0-9-])(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color|device-cmyk)\(`,
  String.raw`(?<![a-z0-9-])(?:${names.join("|")})(?![a-z0-9-])`,
].join("|"), "gi")

export interface Hit {
  readonly path: string
  readonly line: number
  readonly column: number
  readonly literal: string
}

function expectsMarkColors(call: ts.CallExpression): boolean {
  const access = call.expression
  if (!ts.isPropertyAccessExpression(access) || access.name.text !== "toEqual") return false
  const assertion = access.expression
  if (!ts.isCallExpression(assertion) || assertion.arguments.length !== 1 ||
    !ts.isIdentifier(assertion.expression) || assertion.expression.text !== "expect") return false
  const [actual] = assertion.arguments
  return actual !== undefined && ts.isCallExpression(actual) &&
    ts.isIdentifier(actual.expression) && actual.expression.text === "markColors"
}

function optionField(option: ts.ObjectLiteralExpression, name: string) {
  for (const property of option.properties) {
    if (ts.isPropertyAssignment(property) && ts.isIdentifier(property.name) && property.name.text === name) {
      return property.initializer
    }
  }
}

// Match only the id and its own translation, never the swatch or a nested style.
function translatedMarkOption(node: ts.StringLiteralLike, file: ts.SourceFile): boolean {
  const value = ts.isCallExpression(node.parent) ? node.parent : node
  const field = value.parent
  if (!ts.isPropertyAssignment(field) || field.initializer !== value) return false
  const option = field.parent
  const list = option.parent
  if (!ts.isArrayLiteralExpression(list)) return false
  const owner = list.parent
  const extension = ts.isVariableDeclaration(owner) && owner.name.getText(file) === "markColors"
  const web = ts.isReturnStatement(owner) && ts.isBlock(owner.parent) &&
    ts.isFunctionDeclaration(owner.parent.parent) && owner.parent.parent.name?.text === "markColors"
  const expected = file.fileName.endsWith(".test.ts") && ts.isCallExpression(owner) &&
    owner.arguments[0] === list && expectsMarkColors(owner)
  if (!extension && !web && !expected) return false

  const color = optionField(option, extension ? "value" : "color")
  const label = optionField(option, extension ? "label" : "name")
  if (!color || !ts.isStringLiteralLike(color) || !isColor(color.text) || !label) return false
  if (expected) {
    return node === color || node === label && node.text === color.text.charAt(0).toUpperCase() + color.text.slice(1)
  }
  if (!ts.isCallExpression(label) || !ts.isIdentifier(label.expression) || label.expression.text !== "t") return false
  const key = label.arguments[0]
  return key !== undefined && ts.isStringLiteralLike(key) && (node === color || node === key) &&
    key.text === (extension ? "mark." : "editors.mark.") + color.text
}

// A marker's storage key is data. Do not ignore that same string in a style, SVG or CSS declaration.
function markData(node: ts.StringLiteralLike, file: ts.SourceFile): boolean {
  if (translatedMarkOption(node, file)) return true
  if (!names.includes(node.text)) return false
  const parent = node.parent
  if (ts.isPropertyAssignment(parent) && parent.name.getText(file) === "color") {
    const owner = parent.parent.parent
    if (ts.isPropertyAssignment(owner) && owner.name.getText(file) === "marks") {
      // Invalid marker ids are also test data when exercising the settings decoder.
      return isColor(node.text) || file.fileName.endsWith(".test.ts")
    }
    if (ts.isCallExpression(owner) && owner.expression.getText(file) === "markerColor") return isColor(node.text)
  }
  if (!isColor(node.text)) return false
  if (ts.isVariableDeclaration(parent)) return parent.type?.getText(file) === "MarkColor"
  if (ts.isCallExpression(parent)) return /^expect\(markerColor\(.*\)\)\.toBe$/.test(parent.expression.getText(file))
  if (!ts.isPropertyAssignment(parent) || !["color", "value"].includes(parent.name.getText(file))) return false
  const list = parent.parent.parent
  if (!ts.isArrayLiteralExpression(list)) return false
  const owner = list.parent
  return ts.isVariableDeclaration(owner) && owner.name.getText(file) === "markColors" ||
    ts.isCallExpression(owner) && owner.expression.getText(file) === "expect(markColors).toEqual"
}

function maskComments(source: string): string {
  const parts: string[] = []
  const unclosed = new Set<string>()
  let offset = 0
  for (const opening of source.matchAll(/\/\*|<!--/g)) {
    if (opening.index < offset || unclosed.has(opening[0])) continue
    const closing = opening[0] === "/*" ? "*/" : "-->"
    const end = source.indexOf(closing, opening.index + opening[0].length)
    if (end === -1) {
      // No later opener of this kind can close. Keep scanning for the other kind.
      unclosed.add(opening[0])
      continue
    }
    const next = end + closing.length
    parts.push(source.slice(offset, opening.index), " ".repeat(next - opening.index))
    offset = next
  }
  parts.push(source.slice(offset))
  return parts.join("")
}

export function scanLiterals(path: string, source: string): Hit[] {
  const hits: Hit[] = []
  function scan(text: string, offset: number, pattern = colour) {
    for (const match of text.matchAll(pattern)) {
      const index = offset + match.index
      const line = source.slice(0, index).split("\n").length
      hits.push({ path, line, column: index - source.lastIndexOf("\n", index - 1), literal: match[0] })
    }
  }

  // Tailwind also picks up classes in comments and JSX text.
  scan(source, 0, utility)
  if (/\.tsx?$/.test(path)) {
    // Only escape sequences can introduce a colour absent from the source.
    // Tailwind matches in comments and JSX text have already been collected.
    if (!source.includes("\\") && source.search(colour) === -1) return hits
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
    function visit(node: ts.Node) {
      if (ts.isStringLiteralLike(node)) {
        if (!markData(node, file)) scan(node.text, node.getStart(file) + 1)
      } else if (ts.isTemplateLiteralToken(node)) {
        scan(node.text, node.getStart(file) + 1)
      } else {
        ts.forEachChild(node, visit)
      }
    }
    visit(file)
  } else {
    // Preserve positions while excluding descriptions in stylesheet and markup comments.
    scan(maskComments(source), 0)
  }
  return hits.sort((a, b) => a.line - b.line || a.column - b.column)
}

export function applicationLiterals(root: string) {
  const paths = ["apps/web/index.html"]
  for (const workspace of [
    "apps/web", "apps/extension", "packages/desk-navigation", "packages/review-state",
    "packages/chrome-integration", "packages/extension-sign-in", "packages/page-capture", "packages/tab-drafts",
    "packages/extension-mark-card", "packages/extension-options", "packages/extension-panel",
    "packages/extension-submit-feedback", "packages/extension-target-select",
    "packages/theme-boot", "packages/theme-preferences", "packages/theme-registry", "packages/theme-styles",
    ...readdirSync(join(root, "packages"), { withFileTypes: true })
      .filter(entry => entry.isDirectory() && (entry.name.startsWith("ui-") || entry.name.startsWith("screen-")))
      .map(entry => "packages/" + entry.name),
  ]) {
    const folder = join(root, workspace, "src")
    for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
      if (/\.(?:tsx?|css|html)$/.test(entry.name) && !entry.isDirectory()) {
        const path = relative(root, join(entry.parentPath, entry.name)).split(sep).join("/")
        // This scanner declares CSS colour names to recognise in client source.
        if (path === "packages/theme-registry/src/check/literals.ts") continue
        if (path === "packages/theme-boot/src/splash.css" || path.startsWith("packages/theme-styles/src/themes/")) continue
        paths.push(path)
      }
    }
  }
  return paths.sort().flatMap(path => scanLiterals(path, readFileSync(join(root, path), "utf8")))
}
