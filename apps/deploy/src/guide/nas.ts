import { sharePath } from "../dsm/apis.ts"
import type { NasConfig } from "../config/nas-config.ts"
import { config } from "../settings.ts"
import type { Guide } from "./print.ts"

const share = (folder: string) => folder.split("/").slice(0, 3).join("/")
const volume = (folder: string) => /^\/volume(\d+)/.exec(folder)?.[1] ?? "1"

const permissionSteps = (folder: string, account: string) => [
  `File Station: kattints jobb gombbal a(z) ${sharePath(folder)} mappára › Tulajdonságok (Properties) › Engedély (Permission) fül.`,
  "Speciális beállítások (Advanced options) › Öröklött engedélyek kizárása (Exclude inherited permissions): így a szülőmappa jogai nem érvényesek rá.",
  `Törölj minden sort, kivéve a(z) ${account} felhasználóét (Törlés / Delete). Ha a(z) ${account} nincs a listán: Létrehozás (Create) › Felhasználó vagy csoport: ${account} › Olvasás/Írás (Read/Write) › Kész (Done).`,
  "Jelöld be: Alkalmazás erre a mappára, almappákra és fájlokra (Apply to this folder, sub-folders and files), majd Mentés (Save).",
  `Ellenőrzés: ugyanitt a Jogosultságvizsgáló (Permission Inspector) mutassa, hogy a(z) ${account} felhasználón kívül senki, a users csoport sem fér hozzá.`,
]

// The project folder holds the settings and the secrets: only the deploying administrator may reach it.
export const projectFolderGuide = (folder: string, account: string, missing: boolean, shareMissing: boolean): Guide => ({
  title: missing ? `a projektmappa (${folder}) létrehozása, csak a(z) ${account} számára` : `a projektmappa (${folder}) jogai`,
  steps: [
    ...(shareMissing
      ? [`DSM › Vezérlőpult (Control Panel) › Megosztott mappa (Shared Folder) › Létrehozás (Create): Név: ${sharePath(share(folder)).slice(1)}, Hely: ${volume(folder)}. kötet (Volume ${volume(folder)}). A varázsló többi lépését hagyd az alapértéken; a jogosultságoknál a(z) ${account} kapjon Olvasás/Írás (Read/Write) jogot.`]
      : []),
    ...(missing
      ? [`File Station: nyisd meg a(z) ${sharePath(share(folder))} mappát, és hozd létre benne a(z) ${sharePath(folder)} mappát: Létrehozás (Create) › Mappa létrehozása (Create folder), mélyebb útnál mappánként.`]
      : []),
    ...permissionSteps(folder, account),
  ],
})

// The app runs as APP_USER: the DSM user gives it its own user and group ID.
export const appUserGuide = (user: string): Guide => ({
  title: `az app DSM-felhasználója (${user}) és azonosítói (PUID, PGID)`,
  steps: [
    `DSM › Vezérlőpult (Control Panel) › Felhasználó és csoport (User & Group) › Felhasználó (User) › Létrehozás (Create): Név: ${user}. Jelszónak adj hosszú, véletlen jelszót; ezzel a felhasználóval senki nem lép be.`,
    "A varázslóban a csoport csak a users legyen; a megosztott mappáknál ne adj jogot, az alkalmazásoknál mindent tilts le (Deny), majd Kész (Done).",
    `Vezérlőpult › Feladatütemező (Task Scheduler) › Létrehozás (Create) › Ütemezett feladat (Scheduled Task) › Felhasználó által megadott parancsfájl (User-defined script). Általános (General): Feladat: ${user}-id, Felhasználó: root. Feladatbeállítások (Task Settings) › Parancs (Run command): id ${user} › OK.`,
    `Jelöld ki a feladatot › Futtatás (Run), majd Művelet (Action) › Eredmények megtekintése (View Result). A kimenet alakja: uid=<PUID>(${user}) gid=<PGID>(users). Az uid utáni szám a PUID, a gid utáni a PGID. Ha az eredmény üres: Feladatütemező › Beállítások (Settings) › Kimeneti eredmények mentése (Save output results), és futtasd újra.`,
    "Töröld a feladatot (Törlés / Delete).",
  ],
  note: "Ezt a telepítő nem tudja ellenőrizni. A PUID és a PGID az itt látott két szám legyen.",
})

// The app writes only its data folder, so APP_USER gets read and write there and nowhere else.
export const dataFolderGuide = (settings: NasConfig): Guide => ({
  title: `az adatmappa (${settings.DATA_DIR}) joga a(z) ${settings.APP_USER} számára`,
  steps: [
    `File Station: kattints jobb gombbal a(z) ${sharePath(settings.DATA_DIR)} mappára › Tulajdonságok (Properties) › Engedély (Permission) › Létrehozás (Create).`,
    `Felhasználó vagy csoport: ${settings.APP_USER}; Engedély: Olvasás/Írás (Read/Write); Alkalmazás erre: ez a mappa, almappák és fájlok (This folder, sub-folders and files) › Kész (Done) › Mentés (Save).`,
    `Engedély › Speciális beállítások (Advanced options) › Jogosultságvizsgáló (Permission Inspector): ${settings.APP_USER} olvashatja és írhatja a(z) ${settings.DATA_DIR} mappát. A projektmappára (${settings.NAS_DIR}) ne adj neki jogot.`,
  ],
  note: "Ezt a telepítő nem tudja ellenőrizni: ha kimarad, az app nem tud írni, nem lesz egészséges, és a telepítő a futására várva hibával áll le.",
})

// The restic password is shown once, when it is created: without it the backup cannot be restored elsewhere.
export const resticGuide = (settings: NasConfig, password: string): Guide => ({
  title: "a mentés jelszavának (restic) eltétele; csak most jelenik meg",
  steps: [
    `Mentsd el egy jelszókezelőbe „Review Desk restic (${settings.PROJECT_NAME})” néven: ${password}`,
    `A NAS-on is megvan (${settings.NAS_DIR}/${config.output.resticEnv}), de ha a NAS elvész, a mentés (${settings.BACKUP_DIR}) csak ezzel a jelszóval állítható vissza.`,
  ],
})
