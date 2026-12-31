import { config } from "../../../config.ts"

export function noteEscapeCancels(key: string, composing: boolean): boolean {
  return key === config.keys.cancel && !composing
}
