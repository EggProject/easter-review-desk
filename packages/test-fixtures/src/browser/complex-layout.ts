import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@easter-review-desk/ui-item/item"
import { Resizable } from "@easter-review-desk/ui-resizable/resizable"
import { Sidebar, SidebarContent, SidebarProvider } from "@easter-review-desk/ui-sidebar/sidebar"
import { SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem } from "@easter-review-desk/ui-sidebar/sidebar-menu"
import {
  Table, TableBody, TableCell, TableContainer, TableHead, TableHeader, TableRow,
} from "@easter-review-desk/ui-table/table"
import { Tabs, TabsContent, TabsList, TabsRoot, TabsTrigger } from "@easter-review-desk/ui-tabs/tabs"
import { Schema } from "effect"
import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { ExampleLabels } from "./control-labels.ts"

const Message = UiSchema.TaggedEnum({
  ChangedTab: { value: Schema.String },
  ChoseInbox: { active: Schema.Boolean },
})

export const ComplexLayout = Html.component({
  name: "ComplexLayout",
  props: ExampleLabels,
  model: Schema.Struct({ tab: Schema.String, inbox: Schema.Boolean }),
  message: Message,
}).make({
  init: () => ({ tab: "inbox", inbox: true }),
  update: {
    ChangedTab: ($, { value }) => $.evolve({ tab: value }),
    ChoseInbox: ($, { active }) => $.evolve({ inbox: active }),
  },
  view: (h, model) => {
    const labels = h.props
    const navigation = (inbox: boolean) => SidebarMenuItem(h).children(SidebarMenuButton(h, {
      key: inbox ? "inbox" : "decisions",
      props: { isActive: model.inbox === inbox, tooltip: inbox ? labels.inbox : labels.decisions },
      onEmit: { Pressed: () => Message.ChoseInbox({ active: inbox }) },
      slots: { content: [inbox ? labels.inbox : labels.decisions] },
    }), SidebarMenuBadge(h).children(inbox ? "3" : "1"))
    return h.div.class("control-example-group").children(
      h.div.attr("data-example", "tabs").children(Tabs(h, {
        props: { value: model.tab, tabs: [{ value: "inbox" }, { value: "decisions" }] },
        onEmit: { Selected: ({ value }) => Message.ChangedTab({ value }) },
        view: tabs => tabs.root(TabsRoot(h)).children(
          tabs.list(TabsList(h).attr("aria-label", labels.sidebar)).children(
            tabs.tab({ element: TabsTrigger(h), value: "inbox" }).children(labels.inbox),
            tabs.tab({ element: TabsTrigger(h), value: "decisions" }).children(labels.decisions),
          ),
          tabs.panel({ element: TabsContent(h), value: "inbox" })?.children(labels.all),
          tabs.panel({ element: TabsContent(h), value: "decisions" })?.children(labels.accepted),
        ),
      })),
      h.div.attr("data-example", "resizable").class("control-example-panels").children(Resizable(h, {
        panels: [{ content: labels.inbox, defaultSize: 50 }, { content: labels.decisions, defaultSize: 50 }],
        orientation: "horizontal",
        withHandle: true,
        handleLabel: labels.sidebar,
        onEmit: { Resized: () => undefined },
      })),
      h.div.attr("data-example", "table").children(
        TableContainer(h).children(
          Table(h).children(
            TableHeader(h).children(
              TableRow(h).children(TableHead(h).children(labels.user), TableHead(h).children(labels.decisions)),
            ),
            TableBody(h).children(
              TableRow(h).children(TableCell(h).children(labels.initials), TableCell(h).children(labels.accepted)),
            ),
          ),
        ),
      ),
      h.div.attr("data-example", "item").children(
        ItemGroup(h).children(Item(h, { variant: "outline" }).children(
          ItemContent(h).children(ItemTitle(h).children(labels.title), ItemDescription(h).children(labels.description)),
        )),
      ),
      h.div.attr("data-example", "sidebar").class("control-example-navigation").children(
        SidebarProvider(h, {
          props: {},
          view: provider => provider.wrapper(h.div).children(Sidebar(h, {
            props: { collapsible: "none", mobileTitle: labels.sidebar, mobileDescription: labels.description },
            slots: {
              content: [SidebarContent(h).children(SidebarMenu(h).children(navigation(true), navigation(false)))],
            },
          })),
        }),
      ),
    )
  },
})
