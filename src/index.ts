// directives/src/index.ts

type DirectiveFn = (element: Element, ...args: any[]) => void
type DirectiveLoader = () => Promise<{ default: DirectiveFn }>
type DirectiveRegistry = Record<string, DirectiveLoader>

/**
 * Active registry. Populated by `registerDirectives()` or by passing a registry
 * directly to `runDirectivesOnPageLoad` / `runDirectivesOnDemand`.
 */
let directiveRegistry: DirectiveRegistry = {}

/**
 * Register directives from the generated `@onewhoknows/directives/compiled` module.
 * Merges into the active registry; safe to call more than once.
 */
export function registerDirectives(registry: DirectiveRegistry): void {
  directiveRegistry = { ...directiveRegistry, ...registry }
}

/**
 * Run all directives in the document on initial page load.
 * Accepts an optional registry so consumers can skip the separate
 * `registerDirectives()` call:
 *
 *   import { directives } from '@onewhoknows/directives/compiled'
 *   runDirectivesOnPageLoad(directives)
 */
export function runDirectivesOnPageLoad(registry?: DirectiveRegistry): Promise<void> {
  if (registry) registerDirectives(registry)

  const run = () => processElements(document.querySelectorAll<Element>('[data-directive]'))

  if (document.readyState === 'loading') {
    return new Promise<void>((resolve) => {
      document.addEventListener(
        'DOMContentLoaded',
        () => { void run().then(resolve) },
        { once: true },
      )
    })
  }
  return run()
}

/**
 * Run directives on demand for a dynamically-added root's descendants.
 * Same optional-registry convenience as `runDirectivesOnPageLoad`.
 */
export function runDirectivesOnDemand(
  root: Document | Element = document,
  registry?: DirectiveRegistry,
): Promise<void> {
  if (registry) registerDirectives(registry)
  return processElements(root.querySelectorAll<Element>('[data-directive]'))
}

async function processElements(elements: ArrayLike<Element>): Promise<void> {
  const arr = Array.from(elements)

  // Resolve every directive module in parallel.
  const resolved = await Promise.all(
    arr.map(async (el) => {
      const raw = el.getAttribute('data-directive')
      if (!raw) return null

      let parsed: { name: string; args: any[] }
      try {
        parsed = JSON.parse(raw)
      } catch {
        console.warn(`Invalid JSON in data-directive: ${raw}`, el)
        return null
      }

      const loader = directiveRegistry[parsed.name]
      if (!loader) {
        console.warn(`Directive "${parsed.name}" not found for element`, el)
        return null
      }

      const mod = await loader()
      return { el, fn: mod.default, args: parsed.args ?? [] }
    }),
  )

  // Run serially in document order so parent directives finish before their
  // descendants' directives begin.
  for (const r of resolved) {
    if (r && typeof r.fn === 'function') r.fn(r.el, ...r.args)
  }
}
