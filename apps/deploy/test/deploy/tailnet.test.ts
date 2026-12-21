import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { nasDir } from "../support/fake-dsm.ts"
import { golden } from "../support/golden.ts"
import { exampleValues } from "../support/nas-settings.ts"
import { installed, scenario, sequence, signIn } from "../support/deploy-run.ts"

const project = { id: "c0ffee-project", name: exampleValues.get("PROJECT_NAME") ?? "" }
const desk = "https://review-desk.example.ts.net"
const html = "https://review-desk-html.example.ts.net"

describe("the two Tailscale nodes", () => {
  it.effect("switches an existing private Postgres project to Funnel without replacing its keys", () => Effect.gen(function* () {
    const { dsm, run } = scenario({
      funnel: true,
      settings: { DB: "postgres", ACCESS: undefined },
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"], files: installed({ DB: "postgres" }, { "postgres-password": "kept" }) },
    })
    yield* run
    expect(dsm.file(`${nasDir}/nas.env`)).toContain("ACCESS=public")
    for (const service of ["desk", "html"]) {
      expect(dsm.file(`${nasDir}/tailscale-config/serve-${service}.json`)).toContain('"AllowFunnel": { "${TS_CERT_DOMAIN}:443": true }')
    }
    expect(sequence(dsm)).not.toContain("upload tailscale.env")
    expect(sequence(dsm)).not.toContain("upload postgres-password")
  }))

  it.effect("prints the approval steps until both addresses answer, restarting the project after each round", () => Effect.gen(function* () {
    const { dsm, io, run, probes } = scenario({
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING", "STOPPED", "RUNNING"], files: installed() },
      reach: [false, false, true, true],
      answers: [...signIn, ""],
    })
    yield* run
    expect(probes).toEqual([`${desk}/openapi.json`, `${html}/`, `${desk}/openapi.json`, `${html}/`])
    const settled = sequence(dsm).slice(sequence(dsm).indexOf("upload nas.env"))
    expect(settled).toEqual([
      "upload nas.env", "SYNO.Docker.Project stop", "SYNO.Docker.Project get", "SYNO.Docker.Project build_stream",
      "SYNO.Docker.Project get", "SYNO.API.Auth logout",
    ])
    expect(io.lines).toContain(`Innen még nem érhető el: ${desk}, ${html}`)
    expect(io.lines).toContain(`Tailscale: mindkét cím válaszol (${desk}, ${html}).`)
    const start = io.transcript.indexOf(`Innen még nem érhető el: ${desk}, ${html}`)
    yield* golden("tailscale-private", io.transcript.slice(start, io.transcript.indexOf(`Tailscale: mindkét cím válaszol (${desk}, ${html}).`) + 1), {})
  }))

  it.effect("with ACCESS=public adds the Funnel step and names only the address that still fails", () => Effect.gen(function* () {
    const { io, run, dsm } = scenario({
      settings: { ACCESS: "public" },
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING", "STOPPED", "RUNNING"], files: installed({ ACCESS: "public" }) },
      reach: [true, false, true, true],
      answers: [...signIn, ""],
    })
    yield* run
    expect(sequence(dsm).filter((call) => call === "SYNO.Docker.Project stop")).toHaveLength(1)
    expect(io.lines).toContain(`Innen még nem érhető el: ${html}`)
    const start = io.transcript.indexOf(`Innen még nem érhető el: ${html}`)
    yield* golden("tailscale-public", io.transcript.slice(start, start + 11), {})
  }))

  it.effect("stops checking when the operator answers kihagyom, without a restart", () => Effect.gen(function* () {
    const { dsm, io, run } = scenario({
      script: { project, statuses: ["RUNNING", "STOPPED", "RUNNING"], files: installed() },
      reach: [false, false],
      answers: [...signIn, "kihagyom"],
    })
    yield* run
    expect(sequence(dsm).filter((call) => call === "SYNO.Docker.Project stop")).toHaveLength(1)
    expect(io.lines).toContain(`A két cím ellenőrzése kimaradt; nyisd meg egy tailnetes gépen: ${desk}`)
    expect(io.lines.at(-1)).toContain("Kész")
  }))
})
