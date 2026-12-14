# @onewhoknows/directives

![Coverage](vitest/badge.svg)

Pass data from [Hono](https://hono.dev/) (server) to a directive (browser function) attached to an html element. The directive receives the element and Hono props.

## Example
- On click directive (browser function):
  ```ts
  // src/onBtnClick.directive.ts

  export default (el: HTMLButtonElement, name: string) => {
    el.addEventListener('click', () => {
      console.log('click', { el, name })
    })
  }
  ```
- On focus directive (browser function):
  ```ts
  // src/onFocus.directive.ts

  export default (el: HTMLButtonElement) => {
    el.addEventListener('focus', () => {
      console.log('focus', { el })
    })
  }
  ```
- Hono (server) using directivesf:
  ```tsx
  // src/Example.tsx

  import type { FC } from 'hono/jsx'
  import { onFocus, onBtnClick } from '@onewhoknows/directives/compiled'

  export const Example = (({ name }) => {
    return <>
      <button data-directive={onBtnClick(name)} type="button">One directive bound</button>

      <button data-directives={[ onFocus(), onBtnClick(name) ]} type="button">Multiple directives bound</button>
    </>
  }) satisfies FC<{ name: string }>
  ```
- The name of the directive (`onBtnClick`, `onFocus` etc.,) matches the directive's filename
- Once a `.directive.ts` file is created, our Vite Plugin puts it @ `@onewhoknows/directives/compiled` via HMR
- **Hover over a directive function (e.g., `onBtnClick()`) and you'll see a JSDoc comment w/ a link to go to its `.directive.ts` file**


## Install

```bash
npm i github:onewhoknows/directives#<commit-hash-from-url>
```

## Use the Vite plugin

```ts
// vite.config.ts

import path from 'path'
import directivesConfig from './directives.config'   // optional
import directivesPlugin from '@onewhoknows/directives/plugin'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [directivesPlugin(directivesConfig)],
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
// src/run-directives.ts

import { directives } from '@onewhoknows/directives/compiled'
import { runDirectivesOnPageLoad } from '@onewhoknows/directives'

runDirectivesOnPageLoad(directives)
```

```tsx
// src/renderer.tsx

import { jsxRenderer } from 'hono/jsx-renderer'
import { Script } from 'vite-ssr-components/hono'


export const renderer = jsxRenderer(async ({ children }) => {
  return <>
    <html>
      <head>
        <Script src='/src/run-directives.ts' />
      </head>

      <body>
        <main>{children}</main>
      </body>
    </html>
  </>
})
```

The plugin scans for `*.directive.ts` files and generates `.directives/index.js` and `.directives/index.d.ts`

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
- The plugin generates files when Vite starts. During `tsc --noEmit` / CI type checks, Vite hasn't run yet, so `.directives/index.d.ts` won't exist. Run the CLI first, package.json example:
  ```json
  "scripts": {
    "typecheck": "directives && tsc --noEmit"
  }
  ```
- Bash example:
  ```bash
  npx directives
  ```
- The CLI reads the same `directives.config.ts` and produces identical output to the plugin — no flags, no arguments.

## Dynamic DOM
- Typically we have a Hono page and we want directives on that page to run on page load
- This is what `run-directives.ts` + `renderer.tsx` do for us in the example above
- Other times we have so code that we add to the DOM after the page load that we want directives to run on once they're placed into the DOM, example:
  ```tsx
  // src/example.api.tsx

  import { Hono } from 'hono'

  export default new Hono()
    .get('/', (c) => { // this code runs on the server
      return <>
        <button data-directive={onBtnClick(name)} type="button">Click Me!</button>
      </>
      }
    )

  ```

  ```ts
  // src/onBtnClick.directive.ts

  import { query } from '@onewhoknows/dom'
  import type { AppType } from '@src/index'
  import { createRPC } from '@onewhoknows/api/fe'
  import { runDirectivesOnDemand } from '@onewhoknows/directives'


  export default (el: HTMLButtonElement, name: string) => { // this code runs in the browser
    const rpc = createRPC<AppType>()
    const main = query('#main').one()

    el.addEventListener('click', async () => {
      if (main.innerHTML) return

      const response = await rpc.api.example.$get()
      const { html } = await response.json()

      main.innerHTML = html
      runDirectivesOnDemand(main)
    })
  }
  ```
