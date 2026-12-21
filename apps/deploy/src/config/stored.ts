import { accessKeys, nasKeys } from "./nas-fields.ts"
import type { NasConfig } from "./nas-config.ts"

// The settings the installer stores in the project folder for the next update: every key except the ones
// that reach the NAS. They hold no secret.
export const storedText = (settings: NasConfig) => [
  "# A Review Desk telepítő tárolt beállításai. Titok nincs benne; a frissítés innen olvassa vissza őket.",
  ...nasKeys.filter((key) => !accessKeys.includes(key))
    .map((key) => `${key}=${/[\s#]/.test(settings[key]) ? JSON.stringify(settings[key]) : settings[key]}`),
].join("\n") + "\n"
