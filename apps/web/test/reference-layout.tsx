import type { ExampleLabels } from "@easter-review-desk/test-fixtures/browser/control-labels"
import { useState } from "react"
import { Item, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "../src/components/ui/item"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "../src/components/ui/resizable"
import { Sidebar, SidebarContent, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider } from "../src/components/ui/sidebar"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../src/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../src/components/ui/tabs"

export function ReferenceLayout({ labels }: { labels: ExampleLabels }) {
  const [inbox, setInbox] = useState(true)
  return (
    <div className="control-example-group">
      <div data-example="tabs">
        <Tabs defaultValue="inbox">
          <TabsList aria-label={labels.sidebar}>
            <TabsTrigger value="inbox">{labels.inbox}</TabsTrigger>
            <TabsTrigger value="decisions">{labels.decisions}</TabsTrigger>
          </TabsList>
          <TabsContent value="inbox">{labels.all}</TabsContent>
          <TabsContent value="decisions">{labels.accepted}</TabsContent>
        </Tabs>
      </div>
      <div data-example="resizable" className="control-example-panels">
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel defaultSize="50%">{labels.inbox}</ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="50%">{labels.decisions}</ResizablePanel>
        </ResizablePanelGroup>
      </div>
      <div data-example="table">
        <Table>
          <TableHeader><TableRow><TableHead>{labels.user}</TableHead><TableHead>{labels.decisions}</TableHead></TableRow></TableHeader>
          <TableBody><TableRow><TableCell>{labels.initials}</TableCell><TableCell>{labels.accepted}</TableCell></TableRow></TableBody>
        </Table>
      </div>
      <div data-example="item">
        <ItemGroup>
          <Item variant="outline">
            <ItemContent>
              <ItemTitle>{labels.title}</ItemTitle>
              <ItemDescription>{labels.description}</ItemDescription>
            </ItemContent>
          </Item>
        </ItemGroup>
      </div>
      <div data-example="sidebar" className="control-example-navigation">
        <SidebarProvider>
          <Sidebar collapsible="none">
            <SidebarContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton tooltip={labels.inbox} isActive={inbox} onClick={() => { setInbox(true); }}>{labels.inbox}</SidebarMenuButton>
                  <SidebarMenuBadge>3</SidebarMenuBadge>
                </SidebarMenuItem>
                <SidebarMenuItem>
                  <SidebarMenuButton tooltip={labels.decisions} isActive={!inbox} onClick={() => { setInbox(false); }}>{labels.decisions}</SidebarMenuButton>
                  <SidebarMenuBadge>1</SidebarMenuBadge>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarContent>
          </Sidebar>
        </SidebarProvider>
      </div>
    </div>
  )
}
