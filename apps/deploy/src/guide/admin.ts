import type { NasConfig } from "../config/nas-config.ts"
import type { Guide } from "./print.ts"
import { containerName, nodeAddress } from "./tailscale.ts"

// There is no public sign-up: the first administrator is created in the running app container.
export const adminGuide = (settings: NasConfig): Guide => ({
  title: "az első admin fiók létrehozása",
  steps: [
    `Container Manager › Konténer (Container) › ${containerName(settings, "app")} › Részletek (Details) › Terminál megnyitása (Open terminal) › Létrehozás (Create) › Indítás paranccsal (Launch with command): sh`,
    "A terminálba írd be: cd /app/apps/server && bun run seed:admin <a te e-mail-címed>",
    "A „Jelszó” kérdésre add meg az admin jelszavát. Ezt kell látnod: Az adminisztrátor létrejött.",
    `Nyisd meg a(z) ${nodeAddress(settings, settings.TS_DESK_HOSTNAME)} címet, és lépj be ezzel az e-mail-címmel és jelszóval.`,
  ],
})
