import { expect, it } from "@effect/vitest"
import { hash } from "node:crypto"
import inventory from "../../../docs/evidence/issue-527/ui-literals.json" with { type: "json" }
import english from "@easter-review-desk/translation-catalogues/locales/en/web.json" with { type: "json" }
import common from "@easter-review-desk/translation-catalogues/locales/hu/common.json" with { type: "json" }
import extension from "@easter-review-desk/translation-catalogues/locales/hu/extension.json" with { type: "json" }
import web from "@easter-review-desk/translation-catalogues/locales/hu/web.json" with { type: "json" }
import { catalogue } from "@easter-review-desk/catalogue-checks/catalogue-checks"

const messages = new Map([
  ...catalogue("common", common),
  ...catalogue("web", web),
  ...catalogue("extension", extension),
])

// Preserve every fixed character. Only the syntax of a substitution changes.
const slot = "\uFFFC"
const templates = new Set([...messages.values()].map(text => text.replace(/<\/?(?:part|intro)>/gu, "").replace(/\{\{[^{}]+\}\}/gu, slot)))

// JSX fragments used to be separated by expressions. Check them inside the
// complete sentences, including punctuation and the original spacing.
const fragments = new Map<string, string[]>([
  [". jelölés", ["@. jelölés"]],
  ["Kapcsold be a rajzolást. ", ["Kapcsold be a rajzolást. Kattints egy elemre az oldalon, vagy húzz keretet egy terület köré. A rajzolást az <key>Esc</key> billentyűvel állíthatod le."]],
  ["Kattints egy elemre az oldalon, vagy húzz keretet egy terület köré. A rajzolást az", ["Kattints egy elemre az oldalon, vagy húzz keretet egy terület köré. A rajzolást az <key>Esc</key> billentyűvel állíthatod le."]],
  ["billentyűvel állíthatod le.", ["Kattints egy elemre az oldalon, vagy húzz keretet egy terület köré. A rajzolást az <key>Esc</key> billentyűvel állíthatod le."]],
  ["session küld tételt", ["@ session küld tételt"]],
  [". kör", ["@. kör"]],
  ["átnézve,", ["@ / @ átnézve, @ változtatás"]],
  ["változtatás", ["@ / @ átnézve, @ változtatás"]],
  ["kép vár átnézésre", ["@ kép vár átnézésre"]],
  ["Átnézett képek (", ["Átnézett képek (@)"]],
  ["megjegyzését", ["Törlöd a kép megjegyzését?"]],
  ["${String(marks)} jelölését", ["Törlöd a kép @ jelölését?"]],
  ["Törlöd a kép ${parts.join(\" és \")}?", ["Törlöd a kép megjegyzését?", "Törlöd a kép @ jelölését?", "Törlöd a kép megjegyzését és @ jelölését?"]],
  [" és ", ["Törlöd a kép megjegyzését és @ jelölését?"]],
  [". jelölés képe", ["@. jelölés képe"]],
  ["px szélességen készült", ["@ px szélességen készült"]],
  [": Jelölt szélesség:", ["@: Jelölt szélesség: @, mért szélesség: @"]],
  [", mért szélesség:", ["@: Jelölt szélesség: @, mért szélesség: @"]],
  ["Az agent küldte ·", ["Az agent küldte · @"]],
  ["vár", ["@ vár"]],
  ["Megjegyzések (", ["Megjegyzések (@)"]],
  ["Körök (", ["Körök (@)"]],
  ["szó törölve,", ["@ szó törölve, <added/>"]],
  ["szó hozzáadva", ["@ szó hozzáadva"]],
  ["${option.label}: ${selected ? \"Kiválasztva\" : \"Ezt választom\"}", ["@: Kiválasztva", "@: Ezt választom"]],
  ["Beküldve:", ["Beküldve: @"]],
])

// #527, issuecomment-7973632437. These six old strings assembled the raw
// refusal messages. No other inventory entries may use this exception.
const refusals = [
  "A döntést",
  "A megjegyzést",
  "A jelölést",
  "A jelölés törlését",
  "${subjects[subject]} a szerver elutasította (${status})",
  "${subjects[subject]} a szerver elutasította: ${reason} (${status})",
]

// #181 checks the original text at each location without repeating obsolete commands.
const toolbar = "apps/web/src/components/review/html/html-mark-toolbar.tsx"
const captureHints = new Map<string, { key: "extensionHint" | "addressHint"; originalDigest: string }>([
  [toolbar + ":58:13", {
    key: "extensionHint",
    originalDigest: "e3e9e9c1bc26c2bc717d1c17c4e15d4a8014c59e4d82268442a408b9d5b0d945",
  }],
  [toolbar + ":68:13", {
    key: "addressHint",
    originalDigest: "5bebfa83c8a615d3a2d26f25dd1340850b6346d2b69452632236be89d74de08b",
  }],
])

it("checks all Hungarian web, extension and theme literals from the main inventory", () => {
  let checked = 0
  const replaced: string[] = []
  const hints: string[] = []
  const retired: string[] = []
  for (const [file, entries] of Object.entries(inventory)) {
    for (const { line, column, text } of entries) {
      checked++
      if (file === "apps/web/src/components/review/refusal-error.ts") {
        replaced.push(text)
        continue
      }
      const source = file + ":" + String(line) + ":" + String(column)
      if (source === "apps/web/src/components/theme-switcher.tsx:16:39" || source === "packages/theme/config.json:9:17") {
        retired.push(text)
        expect(templates, source).not.toContain(text)
        continue
      }
      const hint = captureHints.get(source)
      if (hint) {
        expect(hash("sha256", text), source).toBe(hint.originalDigest)
        hints.push(web.editors.html[hint.key], english.editors.html[hint.key])
        continue
      }
      const parts = fragments.get(text)
      const expected = parts?.map(part => part.replaceAll("@", slot)) ?? [text.replace(/\$\{[^{}]+\}/gu, slot)]
      for (const value of expected) expect(templates, source).toContain(value)
    }
  }
  expect(checked).toBe(511)
  expect(retired).toEqual(["Téma", "Klasszikus"])
  expect(replaced).toStrictEqual(refusals)
  expect(hints).toStrictEqual([
    "Telepítsd vagy engedélyezd a Review Desk bővítményt a Chrome-ban. Mentsd a Desk címét a bővítmény beállításaiban, majd töltsd újra az oldalt.",
    "Install or enable the Review Desk extension in Chrome. Save the Desk address in the extension settings, then reload this page.",
    "Ellenőrizd, hogy a bővítmény beállításaiban mentett cím egyezik-e a megnyitott Desk címével. Mentsd a helyes címet, majd töltsd újra az oldalt.",
    "Check that the address in the extension settings matches the Desk you have open. Save the correct address, then reload this page.",
  ])
})

it("uses the approved Hungarian messages for server errors", () => {
  const approved = {
    "common:server.refused.kind": "Ehhez a tételhez ez a művelet nem használható.",
    "common:server.refused.option": "Válassz az elérhető lehetőségek közül.",
    "common:server.refused.note": "Írj megjegyzést a folytatáshoz.",
    "common:server.refused.status": "A tétel jelenlegi állapotában ez a művelet nem végezhető el.",
    "common:server.refused.reason": "Add meg a visszavonás okát.",
    "common:server.refused.author": "Ezt a jelölést nem módosíthatod.",
    "common:server.refused.unreviewed": "A lezáráshoz nézd át az összes képet.",
    "common:server.refused.round": "Már újabb kör van folyamatban. Nyisd meg az aktuális kört.",
    "common:server.refused.number": "Ez a jelölésszám már foglalt. Frissítsd a jelöléseket.",
    "common:server.submission.screenshot": "A jelölés képe hiányzik vagy hibás.",
    "common:server.submission.target": "Válassz munkamenetet vagy issue-t.",
    "common:server.reviewNotFound": "A keresett tétel nem található.",
    "common:server.invalidResponse": "A szerver válasza hibás.",
    "common:server.requestFailed": "A kérés sikertelen (HTTP {{status}}).",
    "common:server.unavailable": "A művelet sikertelen. Próbáld újra.",
  }
  for (const [key, text] of Object.entries(approved)) expect(messages.get(key), key).toBe(text)
})
