import type { NasConfig } from "../config/nas-config.ts"
import type { Guide } from "./print.ts"

// The Compose names of the two node containers and of the app, as the Container Manager lists them.
export const containerName = (settings: NasConfig, service: string) => `${settings.PROJECT_NAME}-${service}-1`

export const nodeAddress = (settings: NasConfig, host: string) => `https://${host}.${settings.TAILNET}`

const login = (settings: NasConfig, service: string) =>
  `Container Manager › Konténer (Container) › ${containerName(settings, service)} › Részletek (Details) › Napló (Log): keresd a legutolsó „To authenticate, visit:” sort, nyisd meg az alatta álló https://login.tailscale.com/a/… linket, lépj be a tailnet fiókodba, és kattints a Connect gombra. Belépés nélkül a konténer percenként újraindul és új linket ír: mindig a legfrissebbet használd.`

// The nodes start without an auth key: each is approved once through the link in its log.
export const tailscaleGuide = (settings: NasConfig): Guide => ({
  title: `a két Tailscale-gép (${settings.TS_DESK_HOSTNAME}, ${settings.TS_HTML_HOSTNAME}) jóváhagyása a(z) ${settings.TAILNET} tailneten`,
  steps: [
    `Tailscale admin konzol › DNS (https://login.tailscale.com/admin/dns): a MagicDNS legyen bekapcsolva, a HTTPS Certificates résznél kattints: Enable HTTPS. A Tailnet name itt: ${settings.TAILNET}.`,
    ...(settings.ACCESS === "public"
      ? ["Tailscale admin konzol › Access controls (https://login.tailscale.com/admin/acls) › Funnel rész › Add Funnel to policy: ez engedi a Funnelt, vagyis a két cím nyilvános elérését."]
      : []),
    login(settings, "tailscale-desk"),
    login(settings, "tailscale-html"),
    `Tailscale admin konzol › Machines (https://login.tailscale.com/admin/machines): a(z) ${settings.TS_DESK_HOSTNAME} és a(z) ${settings.TS_HTML_HOSTNAME} gép Connected. Mindkettőnél: ⋯ › Disable key expiry, különben a tailnetben beállított érvényességi idő végén újra be kell lépni. Ha a gép neve -1 végződést kapott, töröld a régi, azonos nevű gépet, és nevezd át (⋯ › Edit machine name).`,
  ],
  note: `A telepítő ezután újraindítja a projektet, és innen ellenőrzi a két címet: ${nodeAddress(settings, settings.TS_DESK_HOSTNAME)} és ${nodeAddress(settings, settings.TS_HTML_HOSTNAME)}.`,
})
