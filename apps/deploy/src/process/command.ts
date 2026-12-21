import { Effect, Schema, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"

export class CommandFailed extends Schema.TaggedError<CommandFailed>()("CommandFailed", {
  command: Schema.String,
  code: Schema.optional(Schema.Number),
  cause: Schema.optional(Schema.Defect()),
}) {
  override get message() {
    return this.code === undefined
      ? `a(z) ${this.command} parancs nem indítható`
      : `a(z) ${this.command} parancs ${String(this.code)} kóddal kilépett`
  }
}

const started = (command: string) => (cause: unknown) => new CommandFailed({ command, cause })
const finished = (command: string, code: number) =>
  code === 0 ? Effect.void : Effect.fail(new CommandFailed({ command, code }))

// Runs a command with its output on this terminal, as docker buildx prints its progress.
export const runVisible = Effect.fnUntraced(function* (command: string, args: readonly string[], cwd?: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const code = yield* spawner.exitCode(ChildProcess.make(command, args, { cwd, stdout: "inherit", stderr: "inherit" }))
    .pipe(Effect.mapError(started(command)))
  yield* finished(`${command} ${args[0] ?? ""}`.trim(), code)
})

// Runs a command and returns its standard output.
export const capture = (command: string, args: readonly string[], cwd?: string) => Effect.scoped(Effect.gen(function* () {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  const handle = yield* spawner.spawn(ChildProcess.make(command, args, { cwd, stderr: "inherit" })).pipe(Effect.mapError(started(command)))
  const output = yield* handle.stdout.pipe(Stream.decodeText(), Stream.mkString, Effect.mapError(started(command)))
  const code = yield* handle.exitCode.pipe(Effect.mapError(started(command)))
  yield* finished(`${command} ${args[0] ?? ""}`.trim(), code)
  return output
}))
