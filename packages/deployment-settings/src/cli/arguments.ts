import type { Settings } from "../settings.ts"
import { ConfigInvalid } from "../config/read.ts"
import { isSecretKey, secretRefusal } from "../config/secret-keys.ts"

// Refuses a command line that tries to give a secret, as a flag (--ts-authkey=…) or as KEY=value.
export function secretArguments(config: Settings, args: readonly string[]): ConfigInvalid | undefined {
  const keys = args.flatMap((arg) => {
    const name = (arg.split("=")[0] ?? "").replace(/^-+/, "").toUpperCase().replaceAll("-", "_")
    return isSecretKey(config, name) ? [name] : []
  })
  return keys.length === 0 ? undefined : new ConfigInvalid({ source: "parancssor", problems: keys.map((key) => ({ key, message: secretRefusal })) })
}
