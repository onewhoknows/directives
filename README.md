# @onewhoknows/directives

- Pass data from [Hono](https://hono.dev/) (Server) to Directive (function that runs in the browser)
- Directives are placed on an element
- Directive receives element it's placed on and any props provided by Hono

## Example Directive
- Create:
  ```ts
  // src/onClick.directive.ts

  export default (el: HTMLButtonElement, name: string) => { // this code runs in the browser
    el.addEventListener('click', () => {
      console.log({ name, el })
    })
  }
  ```
- Use:
  ```tsx
  // src/Example.tsx

  import type { FC } from 'hono/jsx'
  import { onClick } from '@onewhoknows/directives/compiled'

  export const Example = (({ name }) => { // this code runs on the server
    return <>
      <button type="button" data-directive={onClick(name)}>Click Me!</button>
    </>
  }) satisfies FC<{ name: string }>
  ```
- Name of the directive matches the filename
- Once a `.directive.ts` file is created, our Vite Plugin picks places access to it into `@onewhoknows/directives/compiled` on HMR
- Hover over `data-directive={onClick(name)}` and you'll see a JSDOC comment w/ a link to go to the `.directive.ts` file


## Install

```bash
npm i github:onewhoknows/directives#<commit-hash-from-url>
```

## Use the Vite plugin

```ts
// vite.config.ts

import path from 'path'
import directivesPlugin from '@onewhoknows/directives/plugin'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [directivesPlugin()],
  resolve: {
    alias: {
      '@onewhoknows/directives/compiled': path.resolve(__dirname, '.directives/index'),
    },
  },
})
```

```ts
// tsconfig.json

"paths": {
  "@onewhoknows/directives/compiled": ["./.directives/index"]
}
```

```ts
// src/lib/run-directives.ts

import { directives } from '@onewhoknows/directives/compiled'
import { runDirectivesOnPageLoad } from '@onewhoknows/directives'

runDirectivesOnPageLoad(directives)
```

The plugin scans for `*.directive.ts` files and generates `.directives/index.js` + `index.d.ts` with:
- a typed emitter per directive (returns the JSON string for `data-directive`)
- a `directives` registry the runtime uses

## Config

Optional file at the project root — `directives.config.ts` (or `.js` / `.mjs` / `.mts`). Everything is optional; omitted keys fall back to defaults.

```ts
// directives.config.ts

import type { DirectivesConfig } from '@onewhoknows/directives/plugin'

export default {
  include: ['src'],
  exclude: [],
  outDir: '.directives',
  external: {},
} satisfies Partial<DirectivesConfig>
```

| Key | Type | Default | Meaning |
|---|---|---|---|
| `include` | `string[]` | `['src']` | Directories to scan, relative to cwd. |
| `exclude` | `string[]` | `[]` | Directory **names** to skip anywhere in the tree. |
| `outDir` | `string` | `'.directives'` | Where generated files are written, relative to cwd. |
| `external` | `Record<string, string[]>` | `{}` | Directives provided by other packages: `{ '@scope/pkg': ['name'] }`. |

### Broad scans

Defaults are narrow (`include: ['src']`). If you override `include: ['.']`, add your own defensive excludes — nothing is filtered for you:

```ts
export default {
  include: ['.'],
  exclude: ['node_modules', '.git', 'dist', '.wrangler', '.directives'],
}
```

### External directives

Directives shipped from another package are declared, not scanned:

```ts
export default {
  external: {
    '@hono-modal': ['onConfirmSubmitDirective'],
  },
}
```

The generated registry imports them lazily and throws a clear error at runtime if the name isn't exported from the package.

## CLI

The plugin generates files when Vite starts. During `tsc --noEmit` / CI type checks, Vite hasn't run yet, so `.directives/index.d.ts` won't exist. Run the CLI first.

```json
// package.json
"scripts": {
  "typecheck": "directives && tsc --noEmit"
}
```

Or ad‑hoc:

```bash
npx directives
```

The CLI reads the same `directives.config.ts` and produces identical output to the plugin — no flags, no arguments.
