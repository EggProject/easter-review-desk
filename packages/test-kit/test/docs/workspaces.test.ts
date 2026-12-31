import { globSync, readFileSync } from "node:fs"
import { expect, it } from "@effect/vitest"
import { Schema } from "effect"

const root = new URL("../../../../", import.meta.url)
const read = (file: string) => readFileSync(new URL(file, root), "utf8")
const workspaces = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  workspaces: Schema.Array(Schema.String),
})))(read("package.json")).workspaces
const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ name: Schema.String })))

function workspaceReferences(text: string) {
  return text.match(/@easter-review-desk\/[^\s/`]*/g) ?? []
}

it("reads complete package names before checking them against the workspace list", () => {
  const name = "@easter-review-desk/i18n"
  expect(workspaceReferences(`# ${name}\n\`${name}/messages\``)).toEqual([name, name])
  for (const invalid of ["", "i18n_", "i18n.extra", "i18n-", "I18n"]) {
    const reference = "@easter-review-desk/" + invalid
    expect(workspaceReferences(reference)).toEqual([reference])
  }
})

it("keeps the workspace table and package guides aligned with the installed workspaces", () => {
  const names = workspaces.map(folder => manifest(read(folder + "/package.json")).name)
  const rows = [...read("AGENTS.md").matchAll(/^\| `(@[^ ]+)` \| `([^ ]+)` \|$/gm)]
  expect(rows.map(([, name, folder]) => [folder, name]).sort()).toEqual(
    workspaces.map((folder, index) => [folder, names[index]]).sort(),
  )
  const guides = globSync(["apps/*/AGENTS.md", "packages/*/AGENTS.md"], { cwd: root })
  const external = ["vendor/hyper-core", "vendor/hyper-effect", "vendor/hyper-openapi"]
  expect(workspaces.filter(folder => folder.startsWith("vendor/")).sort()).toEqual(external)
  const project = workspaces.filter(folder => !external.includes(folder))
  expect(guides.sort()).toEqual(project.map(folder => folder + "/AGENTS.md").sort())
  for (const file of guides) {
    for (const name of workspaceReferences(read(file))) expect(names, file).toContain(name)
  }
})

it("keeps app TypeScript projects and source declarations inside a listed workspace", () => {
  const apps = workspaces.filter(folder => folder.startsWith("apps/"))
  const files = globSync(["apps/*/tsconfig.json", "apps/*/src/**/*.d.ts"], { cwd: root })
  expect(files.filter(path => path.endsWith("/tsconfig.json")).sort()).toEqual(
    apps.map(folder => folder + "/tsconfig.json").sort(),
  )
  for (const file of files) expect(apps, file).toContain(file.split("/").slice(0, 2).join("/"))
})
