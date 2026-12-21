import { Effect } from "effect"
import ora from "ora"

interface DockerTerminal {
  readonly output: { readonly isTTY?: boolean }
  readonly errors: NodeJS.WritableStream & { readonly isTTY?: boolean }
  readonly noColor: string | undefined
}

// The translated milestones stay in the log. Only animate the active operation
// on an interactive terminal, leaving stdin and signal handling to the CLI.
export function dockerProgress(label: string, terminal: DockerTerminal = {
  output: process.stdout,
  errors: process.stderr,
  noColor: process.env.NO_COLOR,
}) {
  return Effect.acquireRelease(
    Effect.sync(() => {
      if (!terminal.output.isTTY || !terminal.errors.isTTY || terminal.noColor !== undefined) return
      return ora({ text: label, stream: terminal.errors, discardStdin: false }).start()
    }),
    (spinner) => Effect.sync(() => { spinner?.stop() }),
  )
}
