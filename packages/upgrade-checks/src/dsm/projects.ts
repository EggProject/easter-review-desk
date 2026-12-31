import { Effect, Option, Schema } from "effect"
import { waitFor } from "../deploy/wait.ts"
import { Deployment, say } from "@easter-review-desk/deployment-settings/deployment-settings"
import { apis } from "./apis.ts"
import { Dsm } from "./client.ts"
import { dsmCodes } from "./envelope.ts"
import { DsmRefused, DsmUnexpected } from "./errors.ts"

const Project = Schema.Struct({ name: Schema.String, id: Schema.optional(Schema.String) })
const decodeEntries = Schema.decodeUnknownEffect(Schema.Union([
  Schema.Struct({ projects: Schema.Union([Schema.Array(Project), Schema.Record(Schema.String, Project)]) }),
  Schema.Array(Project),
  Schema.Record(Schema.String, Project),
]))
const decodeStatus = Schema.decodeUnknownEffect(Schema.Struct({ status: Schema.optional(Schema.String) }))
const decodeCreated = Schema.decodeUnknownEffect(Schema.Struct({ id: Schema.optional(Schema.String) }))

type Entry = typeof Project.Type
type Listing = readonly Entry[] | Readonly<Record<string, Entry>>
type Entries = Listing | { readonly projects: Listing }

export const isList = (value: Listing): value is readonly Entry[] => Array.isArray(value)
export const hasProjects = (value: Entries): value is { readonly projects: Listing } => !Array.isArray(value) && "projects" in value

const unexpected = (step: string) => (cause: unknown) => new DsmUnexpected({ step, cause })
const project = (id: string) => ({ id: JSON.stringify(id) })

// The list is keyed by project UUID; older answers use an array or a projects field.
function entriesOf(data: Entries): readonly Entry[] {
  const list: Listing = hasProjects(data) ? data.projects : data
  if (isList(list)) return list
  return Object.entries(list).map(([key, value]) => ({ ...value, id: value.id ?? key }))
}

export const findProject = Effect.fnUntraced(function* (name: string) {
  const step = "projektlista"
  const data = yield* Dsm.use((dsm) => dsm.call(step, apis.project, "list"))
  const entries = yield* decodeEntries(data).pipe(Effect.mapError(unexpected(step)))
  const match = entriesOf(entries).find((entry) => entry.name === name)
  if (match === undefined) return Option.none<string>()
  if (!match.id) return yield* new DsmUnexpected({ step, cause: "id" })
  return Option.some(match.id)
})

export const projectStatus = Effect.fnUntraced(function* (id: string) {
  const step = "projekt lekérdezése"
  const data = yield* Dsm.use((dsm) => dsm.call(step, apis.project, "get", project(id)))
  return (yield* decodeStatus(data).pipe(Effect.mapError(unexpected(step)))).status ?? "UNKNOWN"
})

export const createProject = Effect.fnUntraced(function* (name: string, sharePath: string, compose: string) {
  const step = "projekt létrehozása"
  yield* say(`Projekt létrehozása: ${name} (${sharePath})`)
  const data = yield* Dsm.use((dsm) => dsm.call(step, apis.project, "create", {
    name: JSON.stringify(name), share_path: JSON.stringify(sharePath), content: JSON.stringify(compose), enable_service_portal: "false",
  }))
  const created = (yield* decodeCreated(data ?? {}).pipe(Effect.mapError(unexpected(step)))).id
  if (created !== undefined) return created
  const found = yield* findProject(name)
  if (Option.isNone(found)) return yield* new DsmUnexpected({ step, cause: "a projekt létrejött, de az azonosítója nem derült ki" })
  return found.value
})

// Code 1202 answers the stop of a project that is already stopped: the stop is skipped.
export const stopProject = Effect.fnUntraced(function* (id: string) {
  const step = "projekt leállítása"
  yield* say("Projekt leállítása…")
  const answer = yield* Dsm.use((dsm) => dsm.request(step, apis.project, "stop", project(id)))
  if (!answer.success) {
    if (answer.error?.code !== dsmCodes.alreadyStopped) return yield* new DsmRefused({ step, ...(answer.error && { code: answer.error.code }) })
    yield* say(`A projekt már le van állítva (DSM-hibakód: ${String(dsmCodes.alreadyStopped)}): a leállítás kimarad.`)
    return
  }
  const { config } = yield* Deployment
  const state = yield* waitFor("a projekt leállása", config.waits.stopped,
    projectStatus(id).pipe(Effect.map((status) => status === "STOPPED" ? Option.some(status) : Option.none())))
  yield* say(`Projekt leállítva: ${state}`)
})

export const updateProject = Effect.fnUntraced(function* (id: string, compose: string) {
  yield* say("Compose frissítése…")
  yield* Dsm.use((dsm) => dsm.call("compose frissítése", apis.project, "update", { ...project(id), content: JSON.stringify(compose) }))
})

// Builds and starts the project. RUNNING needs a healthy app, because the backup waits for the app's healthcheck.
export const buildAndStart = Effect.fnUntraced(function* (id: string) {
  yield* say("Újraépítés és indítás…")
  // The DSM may close the build stream while the build goes on; the project status decides.
  yield* Dsm.use((dsm) => dsm.stream("újraépítés", apis.project, "build_stream", project(id)))
  let started = false
  const { config } = yield* Deployment
  const state = yield* waitFor("a projekt futása (az app healthcheckje)", config.waits.running, Effect.gen(function* () {
    const status = yield* projectStatus(id)
    if (status === "RUNNING") return Option.some(status)
    if (status === "STOPPED" && !started) {
      started = true
      yield* say("A build után nem fut; indítás…")
      yield* Dsm.use((dsm) => dsm.stream("indítás", apis.project, "start_stream", project(id)))
    }
    return Option.none()
  }))
  yield* say(`Projekt állapota: ${state}`)
})
