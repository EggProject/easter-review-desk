interface WarningSource {
  id?: string
  loc?: { file?: string; line: number; column: number }
  frame?: string
}

export function viteWarningPolicy() {
  let source: WarningSource | undefined

  function onLog<Level, Log extends WarningSource>(
    level: Level,
    log: Log,
    forward: (level: Level, log: Log) => void,
  ): void {
    const previous = source
    source = level === "warn" ? log : undefined
    try {
      forward(level, log)
    } finally {
      source = previous
    }
  }

  return {
    onLog,
    logger<Logger extends object, Options>(logger: Logger, report: (message: string, options?: Options) => void) {
      function fail(message: string, options?: Options): never {
        const file = source?.loc?.file ?? source?.id
        const location = source?.loc
        const details = [
          message,
          file && location ? [file, location.line, location.column].join(":") : file,
          source?.frame,
        ].filter(Boolean).join("\n")
        report(details, options)
        throw new Error(details)
      }

      return Object.assign(logger, { warn: fail, warnOnce: fail })
    },
  }
}
