import { join } from "node:path"
import { request, type IncomingMessage } from "node:http"
import { Schema } from "effect"
import { deploy, type Target } from "./config.ts"

const decodeEvent = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ Action: Schema.String })))
const decodeInfo = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ SystemTime: Schema.String })))

// The Docker Engine API over the socket the launcher mounts into the Playwright container.
function call(method: string, path: string, body?: string): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const sent = request({ socketPath: deploy.socket, method, path, headers: body ? { "Content-Type": "application/json" } : {} }, resolve)
    sent.once("error", reject)
    sent.end(body)
  })
}

async function text(response: IncomingMessage): Promise<string> {
  response.setEncoding("utf8")
  let body = ""
  for await (const chunk of response) body += String(chunk)
  return body
}

const decodeCreated = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
  Id: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
})))

const secret = (target: Target) =>
  `${join(target.data, "..", "postgres_password")}:${target.postgres.environment.POSTGRES_PASSWORD_FILE}:ro`

export function databaseConnection(target: Target, host: string) {
  const { POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD_FILE } = target.postgres.environment
  return { host: host + "-postgres", database: POSTGRES_DB, user: POSTGRES_USER, passwordFile: POSTGRES_PASSWORD_FILE }
}

function probe(healthcheck: Target["healthcheck"] | Target["postgres"]["healthcheck"], test: readonly string[]) {
  const nanos = (duration: string) => Number.parseInt(duration, 10) * 1e9
  return {
    Test: test, Interval: nanos(healthcheck.interval), Timeout: nanos(healthcheck.timeout),
    StartPeriod: nanos(healthcheck.start_period), Retries: healthcheck.retries,
  }
}

export function postgresOptions(target: Target, host: string) {
  const { image, environment, healthcheck } = target.postgres
  return {
    Image: image, Env: [`TZ=${target.timezone}`, ...Object.entries(environment).map(([name, value]) => `${name}=${value}`)],
    Labels: { [target.network]: host },
    HostConfig: { NetworkMode: target.network, Binds: [secret(target)] },
    Healthcheck: probe(healthcheck, healthcheck.test),
  }
}

export function appOptions(target: Target, host: string, desk: number, html: number) {
  const ports: Readonly<Record<string, number>> = { DESK_PORT: desk, HTML_PORT: html }
  const fill = (text: string) => text.replace(/\$\{(\w+)(?::\?[^}]*)?\}/g, (_, key: string) => {
    if (!ports[key]) throw new Error(`Unexpected app variable ${key}`)
    return String(ports[key])
  })
  const { healthcheck, command } = target
  const folder = command[command.indexOf("--data-dir") + 1]
  if (!folder?.startsWith("/")) throw new Error("Missing app data directory")
  const connection = databaseConnection(target, host)
  return {
    Image: target.image, User: target.user, Env: [`TZ=${target.timezone}`],
    Cmd: command.map((arg, index) => {
      if (command[index - 1] === "--postgres-host") return connection.host
      return arg === folder ? `${folder}/${host}` : fill(arg)
    }),
    Labels: { [target.network]: host },
    HostConfig: { NetworkMode: target.network, Binds: [`${target.data}:${folder}`, secret(target)] },
    Healthcheck: probe(healthcheck, healthcheck.test.map(fill)),
  }
}

async function createContainer(host: string, options: object) {
  const response = await call("POST", `/containers/create?name=${host}`, JSON.stringify(options))
  const answer = await text(response)
  if (response.statusCode !== 201) throw new Error(`Docker create refused: ${String(response.statusCode)} ${answer}`)
  return decodeCreated(answer).Id
}

export async function createApp(target: Target, host: string, desk: number, html: number, origin?: string) {
  const connection = databaseConnection(target, host)
  const database = await createContainer(connection.host, postgresOptions(target, host))
  await runUntilHealthy(database, "start")
  const options = appOptions(target, host, desk, html)
  if (origin) options.Cmd[options.Cmd.indexOf("--desk-origin") + 1] = origin
  return createContainer(host, options)
}

// The daemon clock, so the event stream also replays what happened between the request and the subscription.
async function daemonSeconds(): Promise<string> {
  const { SystemTime } = decodeInfo(await text(await call("GET", "/info")))
  const milliseconds = Date.parse(SystemTime)
  if (Number.isNaN(milliseconds)) throw new Error(`invalid Docker system time ${SystemTime}`)
  return String(Math.floor(milliseconds / 1000))
}

// Starts or restarts the container and resolves on the first healthy status after its new start.
export async function runUntilHealthy(container: string, operation: "start" | "restart"): Promise<readonly string[]> {
  const filters = encodeURIComponent(JSON.stringify({ container: [container], type: ["container"] }))
  const events = await call("GET", `/events?since=${await daemonSeconds()}&filters=${filters}`)
  if (events.statusCode !== 200) throw new Error(`Docker events refused: ${String(events.statusCode)} ${await text(events)}`)
  const actions: string[] = []
  try {
    const response = await call("POST", `/containers/${container}/${operation}`)
    const answer = await text(response)
    if (response.statusCode !== 204) throw new Error(`Docker ${operation} refused: ${String(response.statusCode)} ${answer}`)
    let buffer = ""
    events.setEncoding("utf8")
    for await (const chunk of events) {
      buffer += String(chunk)
      const lines = buffer.split("\n")
      buffer = lines.pop() ?? ""
      for (const line of lines.filter((entry) => entry.trim() !== "")) {
        const { Action } = decodeEvent(line)
        if (Action.startsWith("exec_")) continue
        actions.push(Action)
        const started = actions.includes(deploy.started)
        if (Action === "health_status: unhealthy" || (Action === "die" && (operation === "start" || started))) {
          throw new Error(`Docker ${operation} failed: ${actions.join(", ")}`)
        }
        if (Action === deploy.healthy && started) return actions
      }
    }
    throw new Error(`the Docker event stream ended after ${actions.join(", ")}`)
  } finally {
    events.destroy()
  }
}
