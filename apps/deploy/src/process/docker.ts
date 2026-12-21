import { Effect, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { dockerProgress } from "../terminal/docker-progress.ts"
import { CommandFailed } from "./command.ts"

// BuildKit can echo an entire Dockerfile instruction, including credentials.
// Retain a recognized cause, never the surrounding command, URL or build log.
const dockerProblem = /\b(no space left on device|permission denied|access denied|unauthorized|authentication required|connection refused|cannot connect to the docker daemon|no matching manifest|failed to resolve source metadata|context deadline exceeded|no such file or directory|read-only file system|out of memory)\b/i

export const runDocker = Effect.fnUntraced(function* (
  operation: "buildx build" | "save", target: string, parameters: readonly string[],
) {
  const command = `docker ${operation} ${target}`
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  yield* dockerProgress(command)
  const handle = yield* spawner.spawn(ChildProcess.make("docker", [...operation.split(" "), ...parameters]))
    .pipe(Effect.mapError((cause) => new CommandFailed({ command, cause })))
  const problem = yield* handle.all.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runFold(() => "", (previous, line) => dockerProblem.exec(line)?.[0] ?? previous),
    Effect.mapError((cause) => new CommandFailed({ command, cause })),
  )
  const code = yield* handle.exitCode.pipe(Effect.mapError((cause) => new CommandFailed({ command, cause })))
  if (code !== 0) return yield* new CommandFailed({ command: problem ? `${command} (${problem})` : command, code })
}, Effect.scoped)
