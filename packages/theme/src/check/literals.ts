import { isColor } from "@easter-review-desk/mark-engine/palette"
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

// A marker's storage key is data. Do not ignore that same string in a style, SVG or CSS declaration.
function markData(node: ts.StringLiteralLike, file: ts.SourceFile): boolean {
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
    scan(source.replace(/\/\*.*?\*\/|<!--.*?-->/gs, comment => " ".repeat(comment.length)), 0)
  }
  return hits.sort((a, b) => a.line - b.line || a.column - b.column)
}

export function applicationLiterals(root: string) {
  const paths = ["apps/web/index.html"]
  for (const app of ["web", "extension"]) {
    const folder = join(root, "apps", app, "src")
    for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
      if (/\.(?:tsx?|css|html)$/.test(entry.name) && !entry.isDirectory()) {
        paths.push(relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
      }
    }
  }
  return paths.sort().flatMap(path => scanLiterals(path, readFileSync(join(root, path), "utf8")))
}
