import { runProgram } from "./program.ts"

// With one of these, Git writes another content into the checkout than it has, some of them with a program that only one computer has.
// The attributes text and eol only change the ends of the lines, which decide nothing in these files.
const CHANGING = ["filter", "ident", "working-tree-encoding"]
const HARMLESS = ["unspecified", "unset"]

// Git itself answers, because an attribute can stand in a file of any folder above, behind a pattern or inside a macro.
export async function refuseChangingAttributes(root: string, files: readonly string[]): Promise<void> {
  const input = files.map((file) => `${file}\0`).join("")
  const { errors, output, status } = await runProgram("git", ["check-attr", "--cached", "--stdin", "-z", ...CHANGING], { directory: root, input })
  const fields = output.split("\0")
  // Each answer is a path, an attribute and its value, and the text ends with a separator.
  if (status !== 0 || fields.length !== files.length * CHANGING.length * 3 + 1) {
    throw new Error(`Git does not state the attributes of the files: ${errors}`)
  }
  const found = files.flatMap((_, file) => CHANGING.flatMap((_, attribute) => {
    const start = (file * CHANGING.length + attribute) * 3
    const [path = "", name = "", value = ""] = fields.slice(start, start + 3)
    return HARMLESS.includes(value) ? [] : [`${path} (${name}: ${value})`]
  }))
  if (found.length > 0) {
    throw new Error(`An attribute of Git can change the content of these files on another computer: ${found.join(", ")}`)
  }
}
