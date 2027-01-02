import type { Html } from "effect/ui/html"

export function Table<Message>(h: Html.Tags<Message>) {
  return h.table.class("review-desk-table").attr("data-slot", "table")
}

export const TableContainer = <Message>(h: Html.Tags<Message>) =>
  h.div.class("review-desk-table-container").attr("data-slot", "table-container")

export const TableHeader = <Message>(h: Html.Tags<Message>) =>
  h.thead.attr("data-slot", "table-header")

export const TableBody = <Message>(h: Html.Tags<Message>) =>
  h.tbody.attr("data-slot", "table-body")

export const TableRow = <Message>(h: Html.Tags<Message>) =>
  h.tr.attr("data-slot", "table-row")

export const TableHead = <Message>(h: Html.Tags<Message>) =>
  h.th.attr("data-slot", "table-head").attr("scope", "col")

export const TableCell = <Message>(h: Html.Tags<Message>) =>
  h.td.attr("data-slot", "table-cell")
