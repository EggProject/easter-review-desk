import { mkdir, readdir, unlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

export async function renderGoldens(
  folder: string,
  renders: ReadonlyMap<string, () => Promise<Buffer>>,
): Promise<void> {
  const pictures = new Map<string, Buffer>()
  for (const [name, render] of renders) {
    pictures.set(name, await render())
  }

  // An interrupted render must leave the entire previous set available.
  await mkdir(folder, { recursive: true })
  const previous = await readdir(folder, { withFileTypes: true })
  for (const [name, picture] of pictures) {
    await writeFile(join(folder, name), picture)
  }
  for (const entry of previous) {
    if (entry.isFile() && entry.name.endsWith(".png") && !pictures.has(entry.name)) {
      await unlink(join(folder, entry.name))
    }
  }
}
