import type { ReactNode } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export function ErrorState({ title, description, children }: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="grid min-h-64 w-full min-w-0 flex-1 place-items-center p-6">
      <Card className="w-full max-w-sm text-center text-balance">
        <CardHeader className="gap-2">
          <CardTitle role="alert">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        {children && <CardContent>{children}</CardContent>}
      </Card>
    </div>
  )
}
