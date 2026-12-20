import { config } from "@/config"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"
const palette = config.keys.palette.toUpperCase()
const shortcuts = [
  ["J / ↓", "Következő sor"],
  ["K / ↑", "Előző sor"],
  ["Enter", "Kijelölt tétel megnyitása"],
  ["[", "Előző várakozó tétel"],
  ["]", "Következő várakozó tétel"],
  ["Esc", "Vissza a listához"],
  [`⌘${palette} / Ctrl ${palette}`, "Keresés"],
]
export function KeyboardHelp({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Billentyűk</DialogTitle>
          <DialogDescription>
            Billentyűparancsok a navigációhoz.
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {shortcuts.map(([key, label]) => (
            <li className="flex items-center justify-between gap-4" key={key}>
              <span>{label}</span>
              <Kbd>
                {key === "Enter" ? (
                  <>
                    <span aria-hidden="true">⏎</span>
                    <span className="sr-only">Enter</span>
                  </>
                ) : (
                  key
                )}
              </Kbd>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
