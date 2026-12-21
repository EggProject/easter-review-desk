import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { nasDir, privateFolder } from "../support/fake-dsm.ts"
import { golden } from "../support/golden.ts"
import { exampleValues } from "../support/nas-settings.ts"
import { installed, scenario, sequence, signIn } from "../support/deploy-run.ts"

const project = { id: "c0ffee-project", name: exampleValues.get("PROJECT_NAME") ?? "" }
const folder = exampleValues.get("NAS_DIR") ?? ""
const statuses = ["RUNNING", "STOPPED", "RUNNING"]
const enterAfter = (step: () => void) => () => {
  step()
  return ""
}

describe("the project folder", () => {
  it.effect("prints the steps for a missing folder and its share, and checks again after each step", () => Effect.gen(function* () {
    const { dsm, io, run, work } = scenario({
      script: { project, statuses, files: installed(), folders: { "/docker": undefined, [nasDir]: undefined } },
      answers: (fake) => [...signIn,
        enterAfter(() => fake.folders.set("/docker", privateFolder)),
        enterAfter(() => fake.folders.set(nasDir, privateFolder)),
      ],
    })
    yield* run
    const checks = sequence(dsm).filter((call) => call === "SYNO.FileStation.List getinfo")
    // missing folder and share, missing folder with the share, then private
    expect(checks).toHaveLength(6)
    expect(io.lines.filter((line) => line === `A projektmappa még nincs meg a NAS-on: ${folder}`)).toHaveLength(2)
    expect(io.lines.filter((line) => line.includes("Megosztott mappa (Shared Folder) › Létrehozás (Create): Név: docker"))).toHaveLength(1)
    expect(io.lines).toContain(`Projektmappa: ${folder} (0700, csak a(z) admin férhet hozzá)`)
    yield* golden("project-folder-missing", io.transcript.slice(0, io.transcript.indexOf(`Projektmappa: ${folder} (0700, csak a(z) admin férhet hozzá)`) + 1),
      { [dsm.port]: "<port>", [work]: "<munkamappa>" })
  }))

  it.effect("reprints the permission steps while others can reach the folder, and uploads nothing before", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({
      script: { project, statuses, files: installed(), folders: { [nasDir]: { user: "admin", is_acl_mode: false, posix: 750 } } },
      answers: (fake) => [...signIn, "", enterAfter(() => fake.folders.set(nasDir, privateFolder))],
    })
    yield* run
    expect(io.lines.filter((line) => line === "A projektmappához más is hozzáférhet (tulajdonos: admin, mód: 750); csak a(z) admin férhet hozzá (0700).")).toHaveLength(2)
    expect(io.lines.filter((line) => line.includes("Öröklött engedélyek kizárása"))).toHaveLength(2)
    const firstUpload = dsm.calls.findIndex(({ method }) => method === "upload")
    const lastCheck = dsm.calls.findLastIndex(({ method, params }) => method === "getinfo" && params.path === JSON.stringify([nasDir]))
    expect(lastCheck).toBeLessThan(firstUpload)
  }))

  it.effect("asks the operator to confirm ACL permissions and shows the steps until the answer is igen", () => Effect.gen(function* () {
    const { io, run } = scenario({
      script: { project, statuses, files: installed(), folders: { [nasDir]: { user: "admin", is_acl_mode: true, posix: 777 } } },
      answers: [...signIn, "?", "N", "", "I"],
    })
    yield* run
    expect(io.questions.filter((question) => question.includes("Jogosultságvizsgálója (Permission Inspector)"))).toHaveLength(3)
    expect(io.lines.filter((line) => line.includes("Következő teendő"))).toHaveLength(1)
    expect(io.lines).toContain(`Projektmappa: ${folder} (ACL, a Jogosultságvizsgálóval ellenőrizve)`)
  }))

  it.effect("--check prints the missing steps without waiting and without writing", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({ check: true, script: { folders: { [nasDir]: undefined } } })
    yield* run
    expect(io.lines).toContain(`A projektmappa még nincs meg a NAS-on: ${folder}`)
    expect(io.lines.some((line) => line.startsWith("Teendő: a projektmappa"))).toBe(true)
    expect(io.questions).toHaveLength(signIn.length)
    expect(sequence(dsm)).toEqual(["SYNO.API.Auth login", "SYNO.FileStation.List getinfo", "SYNO.FileStation.List getinfo", "SYNO.API.Auth logout"])
  }))
})
