// The one pattern of the repository for the path of a home folder on somebody's computer, and the places that hold it.
// The commit check of CI runs it without an install, so it imports nothing from npm.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

// A letter of a name outside ASCII can also be encoded as in a web address.
const encodedName = String.raw`(?:[\p{L}\p{N}_]|%[C-Fc-f][\dA-Fa-f]%[89ABab])`
// The folder of the GitHub runners is nobody's home.
const notRunner = String.raw`(?!runner(?!\.?[\p{L}\p{N}_-]))`
const relativeSeparator = String.raw`(?:\\+|\\*\/|%2[Ff]|%5[Cc])`
const driveSeparators = String.raw`(?:\\|\/|%2[Ff]|%5[Cc])+`

// The home folder of a person on macOS, Linux or Windows. A placeholder such as `<name>`, a web address and
// the folder of the GitHub runners do not match.
export const homeFolder = new RegExp([
  // macOS
  String.raw`\/Users\\*\/(?<!https?:(?:\\*\/){2}[\w.:/%~\\-]*)[\p{L}\p{N}_]`,
  // Linux
  String.raw`(?<![\p{L}\p{N}_.\\-])\\*\/home\\*\/${notRunner}[\p{L}\p{N}_]`,
  // Windows with backslashes
  String.raw`[A-Za-z]:\\+[Uu]sers\\+[\p{L}\p{N}_]`,
  // Windows also with slashes or encoded. A drive is one letter, so the scheme of a web address is none; the
  // letter of an escape such as %2F or \n before the drive does not count.
  String.raw`(?<!(?<![\\%][\dA-Fa-f]?)[A-Za-z])[A-Za-z](?::|%3[Aa])${driveSeparators}[Uu]sers${driveSeparators}${encodedName}`,
  // A drive of Windows in the Windows Subsystem for Linux, also in lower case
  String.raw`\/mnt\/[a-z]\/users\/[\p{L}\p{N}_]`,
  // Relative, out of the current folder, also encoded. The letter of an escape before the dots does not count.
  String.raw`(?<!(?<![\\%][\dA-Fa-f]?)[\p{L}\p{N}_.])\.\.${relativeSeparator}(?:Users|home)${relativeSeparator}${notRunner}${encodedName}`,
  // Encoded as in a web address, but not as a part of one. The search back for the address comes last, because
  // it takes quadratic time when it runs at every separator of a long line.
  String.raw`%2[Ff]Users%2[Ff](?<!https?(?::|%3[Aa])(?:%2[Ff]|\\*\/){2}[\w.:/%~\\-]*)${encodedName}`,
  String.raw`(?<!(?<!%[\dA-Fa-f]?)[\p{L}\p{N}_.\\-])%2[Ff]home%2[Ff]${notRunner}${encodedName}`,
  // With dashes, as Claude Code names the folder of a project, also in the Windows Subsystem for Linux
  String.raw`(?<![\p{L}\p{N}_}&])-Users-[\p{L}\p{N}_]`,
  String.raw`(?<![\p{L}\p{N}_}&])-mnt-[a-z]-[Uu]sers-[\p{L}\p{N}_]`,
  String.raw`(?<![\p{L}\p{N}_}&-])-home-(?!runner-)[\p{L}\p{N}_]`,
].join("|"), "u")

const fileName = "a file name"

// Git writes a line feed or a quote in the name of a patch as an escape, whose letter can hide where the path begins.
const isHomeFolderName = (name: string) => homeFolder.test(name) || homeFolder.test(name.replace(/\\(?:\d{3}|.)/gu, " "))

function git(args: readonly string[], input = ""): string {
  // A limit for the output would stop the check of a large change.
  return execFileSync("git", args, { encoding: "utf8", input, maxBuffer: Infinity, stdio: "pipe" })
}

// The files that a change adds the path to. `show` is the Git command that prints the change of `revisions`.
function changePlaces(show: readonly string[], revisions: readonly string[] = []): string[] {
  // The .gitattributes of the change could call a text file binary, so Git reads the attributes of an empty tree.
  const noAttributes = `--attr-source=${git(["hash-object", "-t", "tree", "--stdin"]).trim()}`
  const read = (...options: readonly string[]) => git([noAttributes, "-c", "core.quotePath=false", ...show,
    "--no-renames", "--diff-filter=d", ...options, ...revisions])
  const places = read("--name-only", "-z").split("\0").some((name) => homeFolder.test(`/${name}`)) ? [fileName] : []
  // In the --cc patch of a merge, a line that no parent has is marked once for every parent.
  const patch = read("--unified=0", "--no-color", "--no-ext-diff", "--no-textconv", "--src-prefix=/", "--dst-prefix=/")
  let file = ""
  let columns = 0
  for (const line of patch.split("\n")) {
    const hunk = /^(@{2,}) /u.exec(line)
    if (line.startsWith("diff --")) columns = 0
    else if (columns === 0 && line.startsWith("+++ ")) file = line.slice(4)
    else if (hunk?.[1] !== undefined) columns = hunk[1].length - 1
    else if (columns > 0 && line.startsWith("+".repeat(columns)) && homeFolder.test(line.slice(columns))) {
      places.push(isHomeFolderName(file) ? fileName : file.replace(/^("?)\//u, "$1"))
    }
  }
  return [...new Set(places)]
}

export function commitPlaces(sha: string): string[] {
  const message = git(["show", "-s", "--no-show-signature", "--no-notes", "--format=%B", sha])
  return [...(homeFolder.test(message) ? ["the commit message"] : []),
    ...changePlaces(["show", "--cc", "--root", "--format=", "--no-show-signature"], [sha])]
}

// The message as Git is going to keep it.
function keptMessage(file: string): string {
  const message = readFileSync(file, "utf8")
  // Git gives a hook this value when no editor opens, and then it keeps the whole message.
  if (process.env.GIT_EDITOR === ":") return message
  // With an editor Git cuts the diff below the scissors and the comments, which can show a removed path.
  return git(["stripspace", "--strip-comments"], message.replace(/^\S+ -{24} >8 -{24}$[^]*/mu, ""))
}

// The commit that Git is about to make, also a merge commit.
function hookPlaces(messageFile: string): string[] {
  const staged = changePlaces(["diff", "--cached"])
    .map((place) => place === fileName ? "a staged file name" : `the staged file ${place}`)
  return [...staged, ...(homeFolder.test(keptMessage(messageFile)) ? ["the commit message"] : [])]
}

function textPlaces(label: string, text: string): string[] {
  return text.split("\n").flatMap((line, index) => homeFolder.test(line) ? [`${label}, line ${index + 1}`] : [])
}

export interface WrittenText { readonly title?: string; readonly body: string | null }

export function isWrittenText(value: unknown): value is WrittenText {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    "body" in value && (typeof value.body === "string" || value.body === null) &&
    (!("title" in value) || typeof value.title === "string")
}

function eventPlaces(file: string): string[] {
  const event: unknown = JSON.parse(readFileSync(file, "utf8"))
  // The first one is the new text; the issue of a comment and the pull request of a review are older.
  const written: unknown = typeof event === "object" && event !== null
    ? ["comment", "review", "issue", "pull_request"].map((key): unknown => Reflect.get(event, key)).find((value) => value !== undefined)
    : undefined
  if (!isWrittenText(written)) throw new Error("the event has no text of a comment, a review, an issue or a pull request")
  return [...textPlaces("the title", written.title ?? ""), ...textPlaces("the text", written.body ?? "")]
}

function check([command, ...files]: readonly string[]): string[] {
  const [file] = files
  if (command === "text" && file !== undefined) {
    return files.flatMap((path, index) => textPlaces(`text ${index + 1}`, readFileSync(path, "utf8")))
  }
  if (file !== undefined && files.length === 1) {
    if (command === "commit") return hookPlaces(file)
    if (command === "event") return eventPlaces(file)
  }
  throw new Error("usage: node .github/scripts/commits/home-folder.mts <commit <message-file> | text <file>... | event <file>>")
}

if (import.meta.main) {
  try {
    const places = check(process.argv.slice(2))
    if (places.length > 0) {
      // The log of a workflow is public, so it names the place and never the path.
      for (const place of places) console.error(`home folder in ${place}`)
      console.error("Name the folder by its role. A text that is public already also needs its earlier versions removed.")
      // Node ends with 1 when it cannot run a script, so a finding has a status of its own.
      process.exitCode = 3
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(homeFolder.test(message) ? "the check could not run, and its error names a home folder" : message)
    process.exitCode = 1
  }
}
