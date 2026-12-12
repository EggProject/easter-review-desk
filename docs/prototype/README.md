# React + TypeScript + Vite + shadcn/ui

This is a template for a new Vite project with React, TypeScript, and shadcn/ui.

## Adding components

To add components to your app, run the following command:

```bash
npx shadcn@latest add button
```

This will place the ui components in the `src/components` directory.

## Using components

To use the components in your app, import them as follows:

```tsx
import { Button } from "@/components/ui/button"
```

## Trying HTML marks

Run `npm run build` in this folder. Then run `npm install` and `npm run open` in `docs/extension` to start the prototype with the companion extension.

```mermaid
flowchart TD
  A[Click an element or drag an area] --> B[Hide the mark layer]
  B --> C[Request a screenshot from the extension]
  C --> D[Crop the visible frame]
  D --> E[Write the note]
  E --> F[Save the mark and picture]
```

## Prototype screens

- Várakozók lists reviews waiting for a response.
- Review shows a selected review and its decision controls.
- Döntések lists recorded decisions.
- Beküldések shows sample submissions from live pages.

To assign a submission, open Beküldések, choose Hozzárendelés on an unassigned card, select a session or issue, and choose Hozzárendelés in the dialog. The card moves to the assigned group.
