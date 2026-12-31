import { Effect } from "effect"
import type { NasConfig } from "../config/nas-config.ts"
import { Deployment } from "../paths.ts"
import { instruct, waitForOperator } from "../guide/print.ts"
import { nodeAddress, tailscaleGuide } from "../guide/tailscale.ts"
import type { UpgradeOperations } from "./operations.ts"
import { say } from "../terminal/report.ts"

// Checks from this machine that both addresses answer. Until they do, it prints the approval steps and, once the
// operator is done, restarts the project: the app shares the Desk node's network, which a node restart replaces.
export const confirmTailnet = Effect.fnUntraced(function* <Session, Probe>(
  { reachable, buildAndStart, stopProject }: UpgradeOperations<Session, Probe>, settings: NasConfig, id: string,
) {
  const { config } = yield* Deployment
  const desk = nodeAddress(settings, settings.TS_DESK_HOSTNAME)
  const html = nodeAddress(settings, settings.TS_HTML_HOSTNAME)
  const probes = [{ address: desk, url: `${desk}/openapi.json` }, { address: html, url: `${html}/` }]
  for (;;) {
    const failed: string[] = []
    for (const { address, url } of probes) if (!(yield* reachable(url))) failed.push(address)
    if (failed.length === 0) return yield* say(`Tailscale: mindkét cím válaszol (${desk}, ${html}).`)
    yield* say(`Innen még nem érhető el: ${failed.join(", ")}`)
    yield* instruct(tailscaleGuide(config, settings))
    if (settings.ACCESS === "public") {
      const retry = yield* waitForOperator("Enter az újabb próbához, kihagyom az ellenőrzés kihagyásához.")
      if (retry === "kihagyom" || retry === "skip") return yield* say("A nyilvános címek ellenőrzése kimaradt.")
      continue
    }
    const answer = yield* waitForOperator("Ha kész, nyomj Entert. Ha ez a gép nincs a tailneten, és nem tudja ellenőrizni, írd be: kihagyom ")
    if (answer === "kihagyom" || answer === "skip") return yield* say(`A két cím ellenőrzése kimaradt; nyisd meg egy tailnetes gépen: ${desk}`)
    yield* say("A projekt újraindítása, hogy az app a Tailscale-konténer mostani hálózatában fusson.")
    yield* stopProject(id)
    yield* buildAndStart(id)
  }
})
