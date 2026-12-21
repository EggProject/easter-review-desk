import { exampleValues } from "./nas-settings.ts"
import { fakeDsmName, makeCertificate } from "./certificate.ts"

// A local HTTPS server that answers like the DSM Web API, with the codes a test scripts.
export interface DsmCall {
  readonly api: string
  readonly method: string
  readonly params: Readonly<Record<string, string>>
  readonly session: boolean
}

export interface FakeDsmScript {
  login?: (number | "ok")[]
  project?: { readonly id: string; readonly name: string } | undefined
  statuses?: string[]
  images?: string[]
  importCode?: number
  stopCode?: number
  buildCode?: number
  permission?: { is_acl_mode: boolean; posix: number }
  files?: Record<string, string[]>
}

const ok = (data: unknown = {}) => Response.json({ success: true, data })
const fail = (code: number) => Response.json({ success: false, error: { code } })
const decodeJson = (value: string | undefined): unknown => value === undefined ? undefined : JSON.parse(value)
const text = (value: unknown) => typeof value === "string" ? value : ""

// The form fields of a request; an uploaded file is recorded by its file name.
async function readFields(request: Request): Promise<Record<string, string>> {
  const type = request.headers.get("content-type") ?? ""
  const body = await request.text()
  const boundary = /boundary=(.+)$/.exec(type)?.[1]
  if (boundary === undefined) return Object.fromEntries(new URLSearchParams(body))
  const fields: Record<string, string> = {}
  for (const part of body.split(`--${boundary}`)) {
    const match = /name="([^"]+)"(?:; filename="([^"]*)")?[^]*?\r\n\r\n([^]*)\r\n$/.exec(part)
    if (match?.[1] !== undefined) fields[match[1]] = match[2] ?? match[3] ?? ""
  }
  return fields
}

export function startFakeDsm(script: FakeDsmScript, archived: readonly string[]) {
  const calls: DsmCall[] = []
  const images = new Set(script.images ?? [])
  const files = new Map(Object.entries(script.files ?? {}).map(([folder, names]) => [folder, new Set(names)]))
  const login = [...(script.login ?? ["ok"])]
  const statuses = [...(script.statuses ?? ["RUNNING"])]
  let project = script.project
  const certificate = makeCertificate()

  const status = () => (statuses.length > 1 ? statuses.shift() : statuses[0]) ?? "RUNNING"

  const answer = (call: DsmCall): Response => {
    const { api, method, params } = call
    switch (`${api} ${method}`) {
      case "SYNO.API.Auth login": {
        const next = login.shift() ?? "ok"
        return next === "ok" ? ok({ sid: "fake-sid", synotoken: "fake-token" }) : fail(next)
      }
      case "SYNO.API.Auth logout": return ok()
      case "SYNO.FileStation.CreateFolder create": return ok({ folders: [] })
      case "SYNO.FileStation.Upload upload": {
        const folder = params.path ?? ""
        files.set(folder, (files.get(folder) ?? new Set()).add(params.file ?? ""))
        return ok()
      }
      case "SYNO.FileStation.List getinfo":
        return ok({ files: [{ isdir: true, additional: {
          owner: { user: "admin" }, real_path: exampleValues.get("NAS_DIR"), perm: script.permission ?? { is_acl_mode: false, posix: 700 },
        } }] })
      case "SYNO.FileStation.List list": {
        const folder = text(decodeJson(params.folder_path))
        return ok({ files: [...(files.get(folder) ?? [])].map((name) => ({ name })) })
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
      const params = await readFields(request)
      for (const [key, value] of url.searchParams) params[key] = value
      const { api = "", method = "", _sid, ...rest } = params
      const session = _sid === "fake-sid" && request.headers.get("x-syno-token") === "fake-token"
      const call = { api, method, params: rest, session }
      const response = answer(call)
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
    names: () => calls.map(({ api, method }) => `${api} ${method}`),
    finishImport: () => { for (const image of archived) images.add(image) },
    stop: () => server.stop(true),
  }
}

export type FakeDsm = ReturnType<typeof startFakeDsm>
