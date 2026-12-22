import { Preferences } from "@easter-review-desk/contract/http/preferences/preferences"
import { Record } from "effect"

export const additionalFields = Record.map(Preferences.fields, () => ({
  type: "string", required: false, input: true, returned: true,
} as const))
