import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { delimiter, dirname, join } from "node:path"
import { expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { homeFolder, isWrittenText } from "../../../../.github/scripts/commits/home-folder.mts"
import { tempFolder } from "@easter-review-desk/browser-harness/effect/temp-folder"
import { workspaceRoot } from "@easter-review-desk/planner-tests/planner-tests"
import { runStep } from "../release/workflow.ts"
import { run, scripts } from "./process-fixture.ts"

// Put together here, because the check would reject the test file that contains them.
const person = "jdoe"
const unix = (...parts: readonly string[]) => ["", ...parts, person].join("/")
const windows = (drive: string, folder: string, separator: string) => [drive, folder, person].join(separator)
const home = unix("home")
const users = unix("Users")

const found = [
  { form: "lower-case Windows with slashes", text: windows("c:", "users", "/") },
  { form: "lower-case Windows with slashes, escaped as in JSON", text: windows("c:", "users", "\\/") },
  { form: "lower-case Windows with slashes after an escaped line feed", text: `\\n${windows("c:", "users", "/")}` },
  { form: "lower-case Windows with slashes in an address of a file", text: `file:///${windows("d:", "users", "/")}` },
  { form: "encoded macOS", text: encodeURIComponent(`${users}/project`) },
  { form: "encoded Linux", text: encodeURIComponent(`${home}/project`) },
  { form: "encoded in lower case", text: encodeURIComponent(home).toLowerCase() },
  { form: "encoded after an equals sign", text: `open?file%3D${encodeURIComponent(home)}` },
  { form: "encoded in a query of a web address", text: `https://example.com/open?file=${encodeURIComponent(users)}` },
  { form: "encoded Windows", text: encodeURIComponent(windows("C:", "Users", "\\")) },
  { form: "encoded lower-case Windows with slashes", text: encodeURIComponent(windows("c:", "users", "/")) },
  { form: "encoded address of a Windows file", text: encodeURIComponent(`file:///${windows("c:", "users", "/")}`) },
  { form: "encoded letter outside ASCII", text: encodeURIComponent(["", "home", "élise"].join("/")) },
  { form: "relative Linux", text: ["..", "..", "home", person, "project"].join("/") },
  { form: "relative Linux after a tilde", text: ["~", "..", "home", person].join("/") },
  { form: "relative Linux escaped as in JSON", text: ["..", "home", person].join("\\/") },
  { form: "relative Windows", text: ["..", "Users", person].join("\\") },
  { form: "encoded relative Linux", text: encodeURIComponent(["..", "..", "home", person].join("/")) },
  { form: "encoded relative Windows", text: encodeURIComponent(["..", "..", "Users", person].join("\\")) },
  { form: "relative Linux after an escaped line feed", text: `\\n${["..", "home", person].join("/")}` },
  { form: "lower-case WSL", text: ["", "mnt", "c", "users", person].join("/") },
  { form: "lower-case WSL with dashes", text: ["", "mnt", "c", "users", person].join("-") },
  { form: "WSL with dashes", text: ["", "mnt", "c", "Users", person].join("-") },
  { form: "WSL project folder", text: `projects/${["", "mnt", "d", "Users", person, "app"].join("-")}` },
]

const allowed = [
  "/Users/<name>/project", "/home/$USER", "C:\\Users\\<name>", "C:\\Users\\%USERNAME%", "c:/users/<name>", "c:/users/$USER",
  "%2FUsers%2F%3Cname%3E", "%2Fhome%2F%24USER", "C%3A%5CUsers%5C%3Cname%3E", "../../home/<name>", "../home/$USER",
  "-mnt-c-Users-<name>", "-Users-<name>-app",
  "/home/runner/work", "-home-runner-work", "../../home/runner/work", "%2Fhome%2Frunner%2Fwork",
  "&-home-icon", "nav-home-icon", "stay-at-home-office",
  "https://example.com/home/page", "https://example.com/Users/17", "https:\\/\\/example.com\\/Users\\/17",
  encodeURIComponent("https://example.com/home/page"), encodeURIComponent("https://example.com/Users/17"),
  "http://users/list", "https://users/list", encodeURIComponent("https://users/list"),
  "http:\\/\\/users\\/list", "../homepage/index", "see.../home/page",
  "..%2F..%2Fhome%2F%3Cname%3E", "..%2Fhome%2Frunner%2Fwork", "see...%2Fhome%2Fpage", "/mnt/c/users/<name>", "-mnt-c-users-<name>",
]

it.effect.each(found)("the pattern finds the $form form", ({ text }) => Effect.sync(() => {
  expect(homeFolder.test(text), text).toBe(true)
}))

it.effect.each(allowed.map((text) => ({ text })))("the pattern accepts $text", ({ text }) => Effect.sync(() => {
  expect(homeFolder.test(text)).toBe(false)
}))

it.effect("the pattern answers at once for a long run of separators", () => Effect.sync(() => {
  const separators = "\\".repeat(100_000)
  expect(homeFolder.test(`c:${separators}x ..${separators}x /Users${separators}`)).toBe(false)
  expect(homeFolder.test("%2FUser".repeat(50_000))).toBe(false)
}))

it.effect("the guard of a written text accepts every shape GitHub sends", () => Effect.sync(() => {
  for (const value of [{ body: "text" }, { body: null }, { body: "" }, { title: "title", body: "text" },
    { title: "title", body: null, id: 1 }]) {
    expect(isWrittenText(value), JSON.stringify(value)).toBe(true)
  }
  for (const value of [null, undefined, 1, "text", [], {}, { title: "title" }, { body: 1 }, { body: {} },
    { body: undefined }, { title: 1, body: "text" }, { title: null, body: "text" }]) {
    expect(isWrittenText(value), JSON.stringify(value)).toBe(false)
  }
}))

const script = join(scripts, "home-folder.mts")
const isolated = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_EDITOR: ":" }

// Runs the checker and requires that nothing it prints holds the path.
function check(folder: string, args: readonly string[], env: NodeJS.ProcessEnv = isolated) {
  const result = run(process.execPath, [script, ...args], folder, env)
  expect(result.stdout + result.stderr).not.toContain(person)
  return result
}

const places = (result: ReturnType<typeof check>) =>
  result.stderr.split("\n").filter((line) => line.startsWith("home folder in ")).map((line) => line.slice("home folder in ".length))

const inFolder = (use: (folder: string) => void) => Effect.scoped(Effect.map(tempFolder, use))

function repository(folder: string) {
  const git = (...args: readonly string[]) => execFileSync("git", ["-c", "user.name=commit-fixture",
    "-c", "user.email=commit-fixture@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args],
  { cwd: folder, env: isolated, encoding: "utf8" }).trim()
  const write = (path: string, content: string) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), content)
    git("add", "--", path)
  }
  const commitMessage = (message: string) => {
    writeFileSync(join(folder, ".git/message"), message)
    return ".git/message"
  }
  git("init", "--template=", "--initial-branch=main", "-q")
  return { git, write, commitMessage }
}

it.effect("the check of a commit names every staged file, file name and message with the path", () => inFolder((folder) => {
  const { git, write, commitMessage } = repository(folder)
  write("kept.txt", "kept\n")
  git("commit", "-qm", "base")
  write("notes.txt", `first\nsee ${home}/project\nsee ${users}/project\n`)
  write(["Users", person, "empty.txt"].join("/"), "")
  for (const message of [`fix: read ${home}`, `fix: keep the zoom\n\nFound in ${users}/project`]) {
    const result = check(folder, ["commit", commitMessage(message)])
    expect(result.status, result.stderr).toBe(3)
    expect(places(result).sort()).toEqual(["a staged file name", "the commit message", "the staged file notes.txt"])
  }
}))

it.effect("the check of a commit prints no file name whose escaped form hides the path", () => inFolder((folder) => {
  const { write, commitMessage } = repository(folder)
  write(`line\n${["", "home", person].join("-")}`, `${home}\n`)
  write(windows("C:", "Users", "\\"), `${home}\n`)
  const result = check(folder, ["commit", commitMessage("fix: keep the zoom")])
  expect(result.status, result.stderr).toBe(3)
  expect(places(result)).toEqual(["a staged file name"])
}))

it.effect("the check of a commit accepts deleted lines, committed lines and clean changes", () => inFolder((folder) => {
  const { git, write, commitMessage } = repository(folder)
  write("notes.txt", `${home}\nkept\n`)
  git("commit", "-qm", "base")
  write("notes.txt", `${home}\nkept\nmore\n`)
  const added = check(folder, ["commit", commitMessage("fix: keep the zoom")])
  expect(added.status, added.stderr).toBe(0)
  write("notes.txt", "kept\n")
  const deleted = check(folder, ["commit", commitMessage("fix: keep the zoom")])
  expect(deleted.status, deleted.stderr).toBe(0)
  expect(deleted.stdout + deleted.stderr).toBe("")
}))

it.effect.each(["-diff", "binary"])("the check of a commit reads a staged file that .gitattributes calls %s", (attribute) =>
  inFolder((folder) => {
    const { write, commitMessage } = repository(folder)
    write(".gitattributes", `* ${attribute}\n`)
    write("notes.txt", `${home}\n`)
    const result = check(folder, ["commit", commitMessage("fix: keep the zoom")])
    expect(places(result)).toEqual(["the staged file notes.txt"])
  }))

it.effect("the check of a commit leaves out what Git cuts from a message of the editor", () => inFolder((folder) => {
  const { commitMessage } = repository(folder)
  const edited = { ...isolated, GIT_EDITOR: "editor" }
  const file = commitMessage(`fix: keep the zoom\n\n# ${home}\n# ------------------------ >8 ------------------------\n-${home}\n`)
  expect(check(folder, ["commit", file], edited).status).toBe(0)
  expect(places(check(folder, ["commit", file]))).toEqual(["the commit message"])
  const kept = commitMessage(`fix: keep the zoom\n\n${home}\n# comment\n`)
  expect(places(check(folder, ["commit", kept], edited))).toEqual(["the commit message"])
}))

it.effect("the check of texts names the number of the text and the line, never the file", () => inFolder((folder) => {
  writeFileSync(join(folder, "clean"), "clean\n")
  writeFileSync(join(folder, person), `clean\n${home}\n`)
  const result = check(folder, ["text", "clean", person])
  expect(result.status, result.stderr).toBe(3)
  expect(places(result)).toEqual(["text 2, line 2"])
  expect(check(folder, ["text", "clean"]).status).toBe(0)
}))

const events = [
  { kind: "an issue", event: { issue: { title: "clean", body: `clean\n${home}` } }, place: "the text, line 2" },
  { kind: "the title of an issue", event: { issue: { title: home, body: null } }, place: "the title, line 1" },
  { kind: "a comment", event: { comment: { body: home }, issue: { title: "clean", body: "clean" } }, place: "the text, line 1" },
  { kind: "a review", event: { review: { body: users }, pull_request: { title: "clean", body: "clean" } }, place: "the text, line 1" },
  { kind: "a review comment", event: { comment: { body: home }, pull_request: { title: "clean", body: "clean" } }, place: "the text, line 1" },
  { kind: "a pull request description", event: { pull_request: { title: "clean", body: `clean\n\n${users}` } }, place: "the text, line 3" },
]

function eventFile(folder: string, event: unknown): string {
  writeFileSync(join(folder, "event.json"), JSON.stringify(event))
  return join(folder, "event.json")
}

it.effect.each(events)("the check of an event finds the path in $kind", ({ event, place }) => inFolder((folder) => {
  const result = check(folder, ["event", eventFile(folder, event)])
  expect(result.status, result.stderr).toBe(3)
  expect(places(result)).toEqual([place])
}))

it.effect("the check of an event reads only the new text", () => inFolder((folder) => {
  for (const event of [{ comment: { body: "clean" }, issue: { title: home, body: home } },
    { review: { body: null }, pull_request: { title: home, body: home } }]) {
    const result = check(folder, ["event", eventFile(folder, event)])
    expect(result.status, result.stderr).toBe(0)
  }
}))

const unable = [
  { name: "no command", args: [] },
  { name: "no text", args: ["text"] },
  { name: "no message file", args: ["commit"] },
  { name: "no event file", args: ["event"] },
  { name: "an unknown command", args: ["other", "file"] },
  { name: "a missing file", args: ["text", "missing"] },
  { name: "a missing file in a home folder", args: ["text", `${home}/missing`] },
  { name: "an event without a text", args: ["event", "event.json"], event: {} },
  { name: "an event that is no object", args: ["event", "event.json"], event: null },
  { name: "an event whose text is no text", args: ["event", "event.json"], event: { comment: { body: 1 } } },
]

it.effect.each(unable)("the check ends with another status than a finding and prints no path for $name", ({ args, event }) =>
  inFolder((folder) => {
    eventFile(folder, event ?? null)
    const result = check(folder, args)
    expect(result.status, result.stderr).toBe(1)
    expect(result.stderr).not.toBe("")
  }))

const workflow = (name: string) => readFileSync(join(workspaceRoot, `.github/workflows/${name}.yml`), "utf8")

// Answers as GitHub does, writes every call down, and fails the call that holds FAKE_OUTAGE.
const gh = `#!/bin/sh
echo "$*" >> "$FAKE_CALLS"
case "$*" in
  *"\${FAKE_OUTAGE:-no outage}"*)
    echo "HTTP 503" >&2
    exit 1
    ;;
  "api graphql --paginate "*) printf '%s\\n' "$FAKE_REVIEWS" ;;
  "api --paginate repos/owner/repository/pulls/comments?"*) printf '%s\\n' "$FAKE_COMMENTS" ;;
  "api --paginate repos/owner/repository/pulls/"*"/reviews?per_page=100")
    pull_request="https://example.invalid/\${3%/reviews*}"
    printf '%s\\n' "$FAKE_ALL_REVIEWS" | jq --arg address "$pull_request" 'map(select(.pull_request_url == $address))'
    ;;
  "api --paginate "*"/comments?per_page=100 --jq "*)
    for filter; do :; done
    printf '%s\\n' "$FAKE_CONVERSATION" | jq --raw-output "$filter"
    ;;
esac
`

// Runs a step of a workflow and requires that neither its output nor a call to GitHub holds the path.
async function runWithGitHub(folder: string, name: string, step: string, event: unknown, variables: NodeJS.ProcessEnv) {
  const calls = join(folder, "calls")
  writeFileSync(calls, "")
  writeFileSync(join(folder, "gh"), gh, { mode: 0o755 })
  const result = await runStep(workflow(name), step, workspaceRoot, {
    ...isolated, PATH: [folder, dirname(process.execPath), process.env.PATH].join(delimiter), FAKE_CALLS: calls,
    GITHUB_EVENT_PATH: eventFile(folder, event), GITHUB_REPOSITORY: "owner/repository", GITHUB_WORKSPACE: workspaceRoot,
    RUNNER_TEMP: folder, ...variables,
  })
  const asked = readFileSync(calls, "utf8")
  expect(result.output + asked).not.toContain(person)
  return { ...result, calls: asked }
}

const inGitHub = <T>(use: (folder: string) => Promise<T>) =>
  Effect.scoped(Effect.flatMap(tempFolder, (folder) => Effect.promise(() => use(folder))))

const repair = "Whoever wrote the text removes the path and the earlier versions of the text that contain it. " +
  "After that, a member of the organization removes the label path-leak."

const runText = (folder: string, event: unknown) => runWithGitHub(folder, "text", "Check the text for the path of a home folder",
  event, { ADDRESS: "https://example.invalid/comment", NUMBER: "5" })

it.live.each(events.filter(({ event }) => event.issue !== undefined || event.comment !== undefined || event.review !== undefined))(
  "the workflow text marks $kind that holds the path", ({ event }) => inGitHub(async (folder) => {
    const result = await runText(folder, event)
    expect(result.status, result.output).toBe(3)
    expect(result.calls).toBe("api repos/owner/repository/issues/5/labels --raw-field labels[]=path-leak --silent\n" +
      `api repos/owner/repository/issues/5/comments --silent --raw-field body=https://example.invalid/comment contains the path of a home folder. ${repair}\n`)
  }))

it.live("the workflow text writes nothing about a clean text, and nothing when it cannot check", () => inGitHub(async (folder) => {
  for (const [event, status] of [[{ comment: { body: "clean" }, issue: { title: home, body: home } }, 0], [{}, 1]] as const) {
    const result = await runText(folder, event)
    expect(result.status, result.output).toBe(status)
    expect(result.calls).toBe("")
  }
}))

it.live("the workflow text fails when GitHub refuses the label", () => inGitHub(async (folder) => {
  const result = await runWithGitHub(folder, "text", "Check the text for the path of a home folder",
    { issue: { title: "clean", body: home } }, { ADDRESS: "https://example.invalid/issue", NUMBER: "5", FAKE_OUTAGE: "labels" })
  expect(result.status).not.toBe(0)
  expect(result.output).toContain("HTTP 503")
}))

// Texts by the number of their pull request.
type Texts = Readonly<Record<string, readonly string[]>>

interface GitHub {
  readonly reviews?: Texts
  readonly comments?: Texts
  // How many reviews of a pull request GitHub returns at once, and how many pull requests it leaves out.
  readonly reviewLimit?: number
  readonly missingPullRequests?: number
  // The comments that workflows have written in the conversation already.
  readonly conversation?: readonly string[]
  readonly outage?: string
}

const address = (number: string, text: string) => `https://example.invalid/pull/${number}#${text}`

const restTexts = (kind: string, texts: Texts) => JSON.stringify(Object.entries(texts).flatMap(([number, bodies]) =>
  bodies.map((body, index) => ({ body, html_url: address(number, `${kind}-${String(index)}`),
    pull_request_url: `https://example.invalid/repos/owner/repository/pulls/${number}` }))))

// Every pull request stands on a page of its own.
function searchPages({ reviews = {}, reviewLimit = 100, missingPullRequests = 0 }: GitHub): string {
  const nodes = Object.entries(reviews).map(([number, bodies]) => ({ number: Number(number), reviews: {
    totalCount: bodies.length,
    nodes: bodies.map((body, index) => ({ body, url: address(number, `review-${String(index)}`) })).slice(-reviewLimit),
  } }))
  const issueCount = nodes.length + missingPullRequests
  return (nodes.length === 0 ? [[]] : nodes.map((node) => [node]))
    .map((page) => JSON.stringify({ data: { search: { issueCount, nodes: page } } })).join("\n")
}

const runReviews = (folder: string, gitHub: GitHub) => runWithGitHub(folder, "reviews",
  "Check the reviews of the last seven days for the path of a home folder", {}, {
    FAKE_REVIEWS: searchPages(gitHub),
    FAKE_COMMENTS: restTexts("comment", gitHub.comments ?? {}),
    FAKE_ALL_REVIEWS: restTexts("review", gitHub.reviews ?? {}),
    FAKE_CONVERSATION: JSON.stringify((gitHub.conversation ?? []).map((body) => ({ body, user: { login: "github-actions[bot]" } }))),
    FAKE_OUTAGE: gitHub.outage,
  })

const writes = (calls: string) => calls.split("\n").filter((call) => call.includes("--silent")).sort()

const marks = (number: string, ...addresses: readonly string[]) => [
  `api repos/owner/repository/issues/${number}/labels --raw-field labels[]=path-leak --silent`,
  ...(addresses.length === 0 ? [] : [`api repos/owner/repository/issues/${number}/comments --silent --raw-field body=The path of a home folder stands in ${addresses.join(" ")}. ${repair}`]),
]

it.live("the daily look marks every pull request with the path in a review or a review comment, once each", () => inGitHub(async (folder) => {
  const result = await runReviews(folder, {
    reviews: { 6: ["", "clean"], 7: ["clean", `"${users}"`] },
    comments: { 7: [`clean\n${home}\n${home}`], 8: ["clean", `clean\r\n${home}\rclean`], 9: ["clean"] },
  })
  expect(result.status, result.output).toBe(3)
  expect(writes(result.calls)).toEqual([
    ...marks("7", address("7", "review-1"), address("7", "comment-0")),
    ...marks("8", address("8", "comment-1")),
  ].sort())
}))

it.live("the daily look asks for the reviews and the review comments of the last seven days", () => inGitHub(async (folder) => {
  const week = 7 * 24 * 60 * 60 * 1000
  const before = new Date(Math.floor((Date.now() - week) / 1000) * 1000).getTime()
  const result = await runReviews(folder, {})
  const after = Date.now() - week
  expect(result.status, result.output).toBe(0)
  const since = /updated:>=(\S+)/u.exec(result.calls)?.[1] ?? ""
  expect(Date.parse(since)).toBeGreaterThanOrEqual(before)
  expect(Date.parse(since)).toBeLessThanOrEqual(after)
  expect(result.calls).toContain(`search=repo:owner/repository is:pr updated:>=${since}`)
  expect(result.calls).toContain(`api --paginate repos/owner/repository/pulls/comments?since=${since}&per_page=100\n`)
  expect(writes(result.calls)).toEqual([])
}))

it.live("the daily look names only the texts that no comment of a workflow has named", () => inGitHub(async (folder) => {
  const clean = Array.from({ length: 8 }, () => "clean")
  // The address of the last review begins with the address of the named one.
  const result = await runReviews(folder, {
    reviews: { 7: ["clean", home, ...clean, home] },
    conversation: [`${address("7", "review-10")} contains the path of a home folder.`],
  })
  expect(result.status, result.output).toBe(3)
  expect(writes(result.calls)).toEqual(marks("7", address("7", "review-1")).sort())
  const named = await runReviews(folder, {
    reviews: { 7: [home] },
    conversation: [`The path of a home folder stands in ${address("7", "review-0")}. Whoever`],
  })
  expect(named.status, named.output).toBe(3)
  expect(writes(named.calls)).toEqual(marks("7"))
}))

it.live("the daily look reads all reviews of a pull request that has more than GitHub returns at once", () => inGitHub(async (folder) => {
  const result = await runReviews(folder, { reviews: { 6: ["clean"], 7: [home, "clean"] }, comments: { 9: [home] }, reviewLimit: 1 })
  expect(result.status, result.output).toBe(3)
  expect(writes(result.calls)).toEqual([...marks("7", address("7", "review-0")), ...marks("9", address("9", "comment-0"))].sort())
  expect(result.calls).not.toContain("pulls/6/reviews")
}))

it.live("the daily look is red when GitHub does not return every pull request", () => inGitHub(async (folder) => {
  const result = await runReviews(folder, { reviews: { 7: ["clean"] }, missingPullRequests: 1 })
  expect(result.status, result.output).toBe(1)
  expect(result.output).toContain("Not checked: GitHub returned 1 of 2 pull requests.")
}))

it.live.each(["graphql", "pulls/comments", "pulls/7/reviews", "labels[]=", "/comments?per_page", "body="])(
  "the daily look is red when the request %s fails", (outage) => inGitHub(async (folder) => {
    const result = await runReviews(folder, { reviews: { 7: [home, home] }, reviewLimit: 1, outage })
    expect(result.status, result.output).toBe(1)
    expect(result.output).toContain("HTTP 503")
  }))

it.live("no workflow runs a command that stands in a text", () => inGitHub(async (folder) => {
  const marker = join(folder, "marker")
  const command = `touch ${marker}`
  const body = `$(${command}) \`${command}\` "; ${command}; ' ; ${command} #\n${command}\n${home}`
  expect((await runText(folder, { issue: { title: body, body } })).status).toBe(3)
  expect((await runReviews(folder, { reviews: { 7: [body] }, comments: { 8: [body] } })).status).toBe(3)
  expect(existsSync(marker)).toBe(false)
}))
