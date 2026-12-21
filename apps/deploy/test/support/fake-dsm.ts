import { exampleValues } from "./nas-settings.ts"
import { fakeDsmName, makeCertificate } from "./certificate.ts"

// A local HTTPS server that answers like the DSM Web API, with the codes a test scripts.
export interface DsmCall {
  readonly api: string
  readonly method: string
  readonly params: Readonly<Record<string, string>>
  readonly session: boolean
}

export interface FolderSpec {
  readonly user: string
  readonly is_acl_mode: boolean
  readonly posix: number
}

export interface FakeDsmScript {
  login?: (number | "ok")[]
  project?: { readonly id: string; readonly name: string } | undefined
  statuses?: string[]
  images?: string[]
  concurrentFile?: string
  afterBuildCode?: number
  importCode?: number
  stopCode?: number
  buildCode?: number
  // Folders by share path; undefined removes a default folder. By default the share and the project folder exist.
  folders?: Record<string, FolderSpec | undefined>
  // Files by share path of their folder: name and content.
  resticAfterBuild?: boolean
  files?: Record<string, Record<string, string>>
}

export const nasDir = (exampleValues.get("NAS_DIR") ?? "").replace(/^\/volume\d+/, "")
export const privateFolder: FolderSpec = { user: "admin", is_acl_mode: false, posix: 700 }

const ok = (data: unknown = {}) => Response.json({ success: true, data })
const fail = (code: number) => Response.json({ success: false, error: { code } })
const decodeJson = (value: string | undefined): unknown => value === undefined ? undefined : JSON.parse(value)
const text = (value: unknown) => typeof value === "string" ? value : ""
const paths = (value: unknown) => Array.isArray(value) ? value.map(text) : []

// The form fields of a request; an uploaded file is recorded by its file name, with its content.
async function readFields(request: Request): Promise<{ fields: Record<string, string>; upload?: string }> {
  const body = await request.text()
  const boundary = /boundary=(.+)$/.exec(request.headers.get("content-type") ?? "")?.[1]
  if (boundary === undefined) return { fields: Object.fromEntries(new URLSearchParams(body)) }
  const fields: Record<string, string> = {}
  let upload: string | undefined
  for (const part of body.split(`--${boundary}`)) {
    const match = /name="([^"]+)"(?:; filename="([^"]*)")?[^]*?\r\n\r\n([^]*)\r\n$/.exec(part)
    if (match?.[1] === undefined) continue
    fields[match[1]] = match[2] ?? match[3] ?? ""
    if (match[2] !== undefined) upload = match[3]
  }
  return upload === undefined ? { fields } : { fields, upload }
}

export function startFakeDsm(script: FakeDsmScript, archived: readonly string[]) {
  const calls: DsmCall[] = []
  const images = new Set(script.images ?? [])
  const files = new Map(Object.entries(script.files ?? {}).map(([folder, entries]) => [folder, new Map(Object.entries(entries))]))
  const folders = new Map<string, FolderSpec>([["/docker", privateFolder], [nasDir, privateFolder], [nasDir + "/data", privateFolder]])
  for (const [path, spec] of Object.entries(script.folders ?? {})) {
    if (spec === undefined) folders.delete(path)
    else folders.set(path, spec)
  }
  const login = [...(script.login ?? ["ok"])]
  const statuses = [...(script.statuses ?? ["RUNNING"])]
  let lists = 0
  let project = script.project
  const certificate = makeCertificate()

  const status = () => (statuses.length > 1 ? statuses.shift() : statuses[0]) ?? "RUNNING"
  const fileAt = (path: string) => {
    const slash = path.lastIndexOf("/")
    return files.get(path.slice(0, slash))?.get(path.slice(slash + 1))
  }

  const answer = (call: DsmCall, upload: string | undefined): Response => {
    const { api, method, params } = call
    switch (`${api} ${method}`) {
      case "SYNO.API.Auth login": {
        const next = login.shift() ?? "ok"
        return next === "ok" ? ok({ sid: "fake-sid", synotoken: "fake-token" }) : fail(next)
      }
      case "SYNO.API.Auth logout": return ok()
      case "SYNO.FileStation.CreateFolder create": {
        const parents = paths(decodeJson(params.folder_path))
        paths(decodeJson(params.name)).forEach((name, index) => {
          const path = `${parents[index] ?? ""}/${name}`
          if (!folders.has(path)) folders.set(path, privateFolder)
        })
        return ok({ folders: [] })
      }
      case "SYNO.FileStation.Upload upload": {
        const folder = params.path ?? ""
        const name = params.file ?? ""
        const entries = files.get(folder) ?? new Map<string, string>()
        if (script.concurrentFile === name) entries.set(name, "RESTIC_PASSWORD=kept\n")
        if (entries.has(name)) {
          if (params.overwrite === "false") return ok()
          if (params.overwrite !== "true") return fail(1805)
        }
        files.set(folder, entries.set(name, upload ?? ""))
        return ok()
      }
      case "SYNO.FileStation.Download download": {
        const content = fileAt(params.path ?? "")
        return content === undefined ? fail(408) : new Response(content, { headers: { "content-type": "text/plain" } })
      }
      case "SYNO.FileStation.List getinfo":
        return ok({ files: paths(decodeJson(params.path)).map((path) => {
          const spec = folders.get(path)
          return spec === undefined ? { code: 408, path } : {
            isdir: true, path, additional: {
              owner: { user: spec.user }, real_path: `/volume1${path}`, perm: { is_acl_mode: spec.is_acl_mode, posix: spec.posix },
            },
          }
        }) })
      case "SYNO.FileStation.List list": {
        lists++
        if (lists === 2 && script.resticAfterBuild) files.set(nasDir, new Map([["restic.env", "RESTIC_PASSWORD=kept\n"]]))
        if (lists === 2 && script.afterBuildCode !== undefined) return fail(script.afterBuildCode)
        const folder = text(decodeJson(params.folder_path))
        if (!folders.has(folder)) return fail(408)
        return ok({ files: [...(files.get(folder)?.keys() ?? [])].map((name) => ({ name })) })
      }
      case "SYNO.FileStation.Delete start": return ok({ taskid: "delete-1" })
      case "SYNO.Docker.Image list":
        return ok({ images: [...images].map((image) => ({ repository: image.split(":")[0], tags: [image.split(":")[1]] })) })
      case "SYNO.Docker.Image import":
        if (script.importCode !== undefined) return fail(script.importCode)
        for (const image of archived) images.add(image)
        return ok()
      case "SYNO.Docker.Project list":
        return ok(project === undefined ? {} : { [project.id]: { name: project.name } })
      case "SYNO.Docker.Project get": return ok({ status: status() })
      case "SYNO.Docker.Project create":
        project = { id: "project-1", name: text(decodeJson(params.name)) }
        return ok({ id: project.id })
      case "SYNO.Docker.Project stop": return script.stopCode === undefined ? ok() : fail(script.stopCode)
      case "SYNO.Docker.Project update": return ok()
      case "SYNO.Docker.Project build_stream": return script.buildCode === undefined ? new Response("build output\n") : fail(script.buildCode)
      case "SYNO.Docker.Project start_stream": return new Response("start output\n")
      default: return fail(103)
    }
  }

  const server = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    tls: certificate,
    async fetch(request) {
      const url = new URL(request.url)
      const { fields: params, upload } = await readFields(request)
      for (const [key, value] of url.searchParams) params[key] = value
      const { api = "", method = "", _sid, ...rest } = params
      const session = _sid === "fake-sid" && request.headers.get("x-syno-token") === "fake-token"
      const call = { api, method, params: rest, session }
      const response = answer(call, upload)
      calls.push(call)
      return response
    },
  })

  return {
    port: String(server.port),
    certificate: certificate.cert,
    serverName: fakeDsmName,
    calls,
    images,
    files,
    folders,
    file: fileAt,
    names: () => calls.map(({ api, method }) => `${api} ${method}`),
    finishImport: () => { for (const image of archived) images.add(image) },
    stop: () => server.stop(true),
  }
}

export type FakeDsm = ReturnType<typeof startFakeDsm>
