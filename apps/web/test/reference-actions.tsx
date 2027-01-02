import type { ExampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { useState } from "react"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "../src/components/ui/alert-dialog"
import { Button } from "../src/components/ui/button"
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "../src/components/ui/command"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "../src/components/ui/context-menu"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "../src/components/ui/hover-card"
import { Popover, PopoverContent, PopoverTrigger } from "../src/components/ui/popover"
import { toast, Toaster } from "../src/components/ui/toast"

export function ReferenceActions({ labels }: { labels: ExampleLabels }) {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [command, setCommand] = useState("")
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmed, confirm] = useState(false)
  const [selection, select] = useState("")
  function choose(value: string) {
    setCommand(value)
    setPaletteOpen(false)
  }
  return (
    <div className="control-example-group">
      <div data-example="command">
        <Button onClick={() => { setPaletteOpen(true); }}>{labels.keys}</Button>
        <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen}>
          <Command>
            <CommandInput placeholder={labels.keys} />
            <CommandList>
              <CommandEmpty>{labels.empty}</CommandEmpty>
              <CommandGroup heading={labels.sidebar}>
                <CommandItem onSelect={() => { choose(labels.inbox); }}>{labels.inbox}</CommandItem>
                <CommandItem onSelect={() => { choose(labels.decisions); }}>{labels.decisions}</CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </CommandDialog>
        <output>{command}</output>
      </div>
      <div data-example="alert-dialog">
        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogTrigger render={<Button />}>{labels.accept}</AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{labels.title}</AlertDialogTitle>
              <AlertDialogDescription>{labels.description}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{labels.close}</AlertDialogCancel>
              <AlertDialogAction onClick={() => {
                confirm(true)
                setConfirmOpen(false)
              }}>
                {labels.accept}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
        <output>{confirmed && labels.accepted}</output>
      </div>
      <div data-example="context-menu">
        <ContextMenu>
          <ContextMenuTrigger>{labels.more}</ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem onClick={() => { select(labels.change); }}>{labels.change}</ContextMenuItem>
            <ContextMenuItem disabled>{labels.accept}</ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        <output>{selection}</output>
      </div>
      <div data-example="hover-card">
        <HoverCard>
          <HoverCardTrigger>{labels.user}</HoverCardTrigger>
          <HoverCardContent>{labels.initials}</HoverCardContent>
        </HoverCard>
      </div>
      <div data-example="popover">
        <Popover>
          <PopoverTrigger>{labels.comment}</PopoverTrigger>
          <PopoverContent>{labels.description}</PopoverContent>
        </Popover>
      </div>
      <div data-example="toast">
        <Toaster>
          <Button onClick={() => { toast.add({ type: "success", title: labels.saved }) }}>
            {labels.saved}
          </Button>
        </Toaster>
      </div>
    </div>
  )
}
