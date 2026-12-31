import type { Settings } from "../settings.ts"

// The installer accepts no secret: it creates what it needs on the NAS itself.
export const isSecretKey = (config: Settings, key: string) => config.secretKeys.includes(key)

export const secretRefusal = "titkot nem lehet megadni; a telepítő maga hozza létre a NAS-on, ha még nincs ott"
