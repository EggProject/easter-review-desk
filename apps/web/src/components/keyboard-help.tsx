import { useTranslation } from "@easter-review-desk/i18n/runtime"
import { config } from "@easter-review-desk/review-state/config"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Kbd } from "@/components/ui/kbd"

const palette = config.keys.palette.toUpperCase()

export function KeyboardHelp({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useTranslation("web")
  const shortcuts = [
    ["J / ↓", t("navigation.keys.nextRow")],
    ["K / ↑", t("navigation.keys.previousRow")],
    [t("key.enter"), t("navigation.keys.open")],
    ["[", t("navigation.keys.previousItem")],
    ["]", t("navigation.keys.nextItem")],
    [t("key.escape"), t("navigation.keys.back")],
    [`⌘${palette} / Ctrl ${palette}`, t("navigation.search")],
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t("navigation.keys.title")}</DialogTitle>
          <DialogDescription>
            {t("navigation.keys.description")}
          </DialogDescription>
        </DialogHeader>
        <ul className="flex flex-col gap-2">
          {shortcuts.map(([key, label]) => (
            <li className="flex items-center justify-between gap-4" key={key}>
              <span>{label}</span>
              <Kbd>
                {key === t("key.enter") ? (
                  <>
                    <span aria-hidden="true">⏎</span>
                    <span className="sr-only">{t("key.enter")}</span>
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
