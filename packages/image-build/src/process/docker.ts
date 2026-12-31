import { Effect, Stream } from "effect"
import { ChildProcess, ChildProcessSpawner } from "effect/process"
import { dockerProgress } from "../terminal/docker-progress.ts"
import { CommandFailed } from "@easter-review-desk/deployment-settings/deployment-settings"

// BuildKit can echo an entire Dockerfile instruction, including credentials.
// Retain the failed stage and a recognized cause, never the surrounding command, URL or build log.
const failedStage = /^\s*> \[([\w./ -]+)\]/
const dockerProblem = /\b(no space left on device|permission denied|access denied|unauthorized|authentication required|connection refused|cannot connect to the docker daemon|no matching manifest|failed to resolve source metadata|context deadline exceeded|no such file or directory|cannot find (?:package|module) '[@/]*[\w.-]+(?:[/:][\w.-]+)*'|failed to resolve import "[@/]*[\w.-]+(?:[/:][\w.-]+)*"|read-only file system|out of memory)(?!\w)/i

export const runDocker = Effect.fnUntraced(function* (
  operation: "buildx build" | "save", target: string, parameters: readonly string[],
) {
  const command = `docker ${operation} ${target}`
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner
  yield* dockerProgress(command)
  const handle = yield* spawner.spawn(ChildProcess.make("docker", [...operation.split(" "), ...parameters]))
    .pipe(Effect.mapError((cause) => new CommandFailed({ command, cause })))
  const { stage, cause } = yield* handle.all.pipe(
    Stream.decodeText(),
    Stream.splitLines,
    Stream.runFold(() => ({ stage: "", cause: "" }), (previous, line) => ({
      stage: failedStage.exec(line)?.[1] ?? previous.stage,
      cause: dockerProblem.exec(line)?.[0] ?? previous.cause,
    })),
    Effect.mapError((cause) => new CommandFailed({ command, cause })),
  )
  const code = yield* handle.exitCode.pipe(Effect.mapError((cause) => new CommandFailed({ command, cause })))
  const problem = [stage, cause].filter(Boolean).join(": ")
  if (code !== 0) return yield* new CommandFailed({ command: problem ? `${command} (${problem})` : command, code })
}, Effect.scoped)
