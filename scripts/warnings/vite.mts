import { inspect } from "node:util"

interface WarningSource {
  message: string
  plugin?: string
  id?: string
  loc?: { file?: string; line: number; column: number }
  frame?: string
}

interface PluginWarnings {
  onwarn?: (log: WarningSource, forward: () => void) => void
}

export function viteWarningPolicy<Options>(report: (message: string, options?: Options) => void) {
  let plugins: PluginWarnings = {}

  function fail(message: string, options?: Options): never {
    report(message, options)
    throw new Error(message)
  }

  function onLog<Level, Log extends WarningSource>(
    level: Level,
    log: Log,
    forward: (level: Level, log: Log) => void,
  ): void {
    if (level !== "warn") {
      forward(level, log)
      return
    }

    function rejectWarning(): never {
      const { message, loc, frame, ...metadata } = log
      const details = [log.plugin ? `[plugin ${log.plugin}] ${message}` : message]
      if (loc) details.push([loc.file ?? log.id, loc.line, loc.column].join(":"))
      if (frame) details.push(frame)
      details.push(inspect(metadata, { depth: null, maxArrayLength: null, maxStringLength: null }))
      return fail(details.join("\n"))
    }

    // React handles directives before Vite's default logger drops some other warning codes.
    if (plugins.onwarn) plugins.onwarn(log, rejectWarning)
    else rejectWarning()
  }

  return {
    onLog,
    usePluginWarnings(options: PluginWarnings) {
      plugins = options
    },
    logger<Logger extends object>(logger: Logger) {
      return Object.assign(logger, { warn: fail, warnOnce: fail })
    },
  }
}
