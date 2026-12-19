# @onewhoknows/directives


[![Coverage](vitest/badge.svg)]()


Pass data & HTML elements, from [Hono](https://hono.dev/) (server-side TSX), to typed client side functions (Directives)


## How It Works
1. **Create a Directive:** 
    - Create a directive file: `src/<name>.directive.ts`, example names:
    - Its filename becomes the directive name
    - Our Vite plugin (and `directives` CLI) scans `*.directive.ts` files and makes them available at `@onewhoknows/directives/compiled`
1. **Bind to Hono Element:**
    - Bind one directive: `<a data-directive={onFocus()} />`
    - Bind multiple directives: `<button data-directives={onFocus(), onClick(serverSideProp1, serverSideProp2)} />`
1. **Compile directives:**
    - Happens automatically during HMR thanks to our Vite Plugin
    - Happens on demand w/ our CLI by running `build-directives`
1. **Run directives:**
    - To run all directives on a page, on page load, call `runDirectivesOnPageLoad()`
    - To run directives on an html element (e.g., added to the DOM post page load), call `runDirectivesOnDemand(element)`


## Example
- Create a directive, example: `src/onFocus.directive.ts`
  ```ts
  export default (el: HTMLButtonElement) => {
    el.addEventListener('focus', () => {
      console.log('focus', { el })
    })
  }
  ```
- Create another directive, example: `src/onBtnClick.directive.ts`
  ```ts
  export default (el: HTMLButtonElement, foo: string, bar: boolean) => { // foo & bar hn
  // rops move from Hono (server) to Browser
    el.addEventListener('click', () => {
      console.log('click', { el, foo, bar })
    })
  }
  ``
- Bind directives to Hono
  ```tsx
  // src/Example.tsx

  import type { FC } from 'hono/jsx'
  import { onFocus, onBtnClick } from '@onewhoknows/directives/compiled'

  export const Example = (({ foo, bar }) => {
    return (
      <>
        <button data-directive={onFocus()} type="button">
          One directive bound
        </button>

        {/* Hovering over a directive (e.g., onFocus()) in the editor shows a JSDoc link, click the link to launch its `.directive.ts` source file */}
        <button data-directives={[ onFocus(), onBtnClick(foo, bar) ]} type="button">
          Multiple directives bound
        </button>
      </>
    )
  }) satisfies FC<{ foo: string, bar: boolean }>
  ```


## Setup
- Add plugin, alias and optional `directivesConfig` to `vite.config.ts`:
    ```ts
    import path from 'node:path'
    import { fileURLToPath } from 'node:url'
    import { defineConfig } from 'vite'
    import directivesPlugin from '@onewhoknows/directives/plugin'
    import directivesConfig from './directives.config' // optional

    const __dirname = path.dirname(fileURLToPath(import.meta.url))

    export default defineConfig({
      plugins: [directivesPlugin(directivesConfig)],
      resolve: {
        alias: {
          '@src': path.resolve(__dirname, 'src'),
          '@onewhoknows/directives/compiled': path.resolve(__dirname, '.directives/index'),
        },
      },
    })
    ```
- Update `tsconfig.json` with directives alias:
    ```json
    {
      "compilerOptions": {
        "paths": {
          "@onewhoknows/directives/compiled": ["./.directives/index"]
        }
      }
    }
    ```
- Create `src/run-directives.ts` to run on page load:
    ```ts
    import { directives } from '@onewhoknows/directives/compiled'
    import { runDirectivesOnPageLoad } from '@onewhoknows/directives'

    runDirectivesOnPageLoad(directives)
    ```
- Add `vite-ssr-components` to project:
    - `npm i vite-ssr-components -D`
- Add `run-directives.ts` to renderer, example: `src/renderer.tsx`
    ```tsx
    import { jsxRenderer } from 'hono/jsx-renderer'
    import { Script } from 'vite-ssr-components/hono'

    export const renderer = jsxRenderer(async ({ children }) => {
      return (
        <html>
          <head>
            <Script src="/src/run-directives.ts"/>
          </head>
          <body>
            <main>{children}</main>
          </body>
        </html>
      )
    })
    ```


## `runDirectivesOnDemand()`
- `runDirectivesOnPageLoad(directives)`, as seen above, run directives on initial page load
- If your server returns HTML fragments post page load and you inject them into the DOM, call `runDirectivesOnDemand(container)` on the injected element that has directives, example:
- `src/Page.tsx`
  ```tsx
  import type { FC } from 'hono/jsx'
  import { onLoadPanelClick } from '@onewhoknows/directives/compiled'

  export const Page = (({ person }) => {
    return <>
      <button data-directive={onLoadPanelClick(person)} type="button">
        Load Dynamic Panel
      </button>

      <div id="panel-container"></div>
    </>
  }) satisfies FC<{ person: string }>
  ```
- `src/onLoadPanelClick.directive.ts`
  ```ts
  import { query } from '@onewhoknows/dom'
  import type { AppType } from '@src/index'
  import { createRPC } from '@onewhoknows/api/fe'
  import { runDirectivesOnDemand } from '@onewhoknows/directives'

  export default (el: HTMLButtonElement, person: string) => {
    const rpc = createRPC<AppType>()
    const panelContainer = query<HTMLDivElement>('#panel-container').one()

    el.addEventListener('click', async () => {
      if (panelContainer.innerHTML) return // only load once

      const response = await rpc.api.panel.$get({ param: { person } })
      const { html } = await response.json()

      panelContainer.innerHTML = html
      runDirectivesOnDemand(panelContainer)
    })
  }
  ```
- `src/panel.api.tsx`
  ```tsx
  import { Hono } from 'hono'
  import { onPanelLoaded } from '@onewhoknows/directives/compiled'

  export default new Hono().get('/:person', (c) => {
    const person = c.req.param('person')

    return c.html(
      <div data-directive={onPanelLoaded(person)} class="panel">
        <p>Loaded panel for {person}</p>
      </div>
    )
  })
  ```
- `src/onPanelLoaded.directive.ts`
  ```ts
  export default (el: HTMLDivElement, person: string) => {
    console.log('Panel Loaded', el, person)
  }
  ```


## Configuration
- Add an optional `directives.config.ts` (or `.js` / `.mjs` / `.mts`) at the project root. Omitted fields use their defaults:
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
- `directives.config.ts` props:
    | Option | Type | Default | Description |
    |---|---|---|---|
    | `include` | `string[]` | `['src']` | Directories to scan for `*.directive.ts` files, relative to `cwd`. |
    | `exclude` | `string[]` | `[]` | Directory names to skip anywhere during scanning. |
    | `outDir` | `string` | `'.directives'` | Output directory for generated `.js` and `.d.ts` files, relative to `cwd`. |
    | `external` | `Record<string, string[]>` | `{}` | Directives w/in node_modules: `{ '@scope/pkg': ['name'] }`. |
- The `external` props lets us declare directives provided by external packages (w/in `node_modules`):
    ```ts
    export default {
      external: {
        '@hono-modal': ['onConfirmSubmitDirective'],
      },
    }
    ```
- If you set `include: ['.']` then nothing is filtered automatically, so explicitly exclude build/cache folders, example:
    ```ts
    export default {
      include: ['.'],
      exclude: ['node_modules', '.directives'],
    }
    ```


## CLI
- `npx build-directives` takes no flags or arguments and uses the optional `directives.config.ts` to produce the exact same output as the Vite plugin, example:
- Call our CLI w/ `bash`:
    ```bash
    npx directives
    ```
- Call our CLI from `package.json`
    ```jsonc
    {
      "scripts": {
        "typecheck": "build-directives && tsc --noEmit"
      }
    }
    ```


## Install
- npm: `npm install @onewhoknows/directives`
- pnpm: `pnpm add @onewhoknows/directives`
- yarn: `yarn add @onewhoknows/directives`
- bun: `bun add @onewhoknows/directives`
- deno: `deno add npm:@onewhoknows/directives`


## License
- MIT
