// directives/src/index.ts

type DirectiveFn = (element: Element, ...props: any[]) => void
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

  const run = () => processElements(
    document.querySelectorAll<Element>('[data-directive], [data-directives]'),
  )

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
  return processElements(
    root.querySelectorAll<Element>('[data-directive], [data-directives]'),
  )
}

async function processElements(elements: ArrayLike<Element>): Promise<void> {
  const arr = Array.from(elements)

  const resolved = await Promise.all(
    arr.map(async (el) => {
      const directives = parseDirectives(el)
      if (directives.length === 0) return null

      const loaders: Array<{ fn: DirectiveFn; props: any[] }> = []
      for (const item of directives) {
        const loader = directiveRegistry[item.name]
        if (!loader) {
          console.warn(`Directive "${item.name}" not found for element`, el)
          continue
        }
        const mod = await loader()
        loaders.push({ fn: mod.default, props: item.props ?? [] })
      }

      return { el, directives: loaders }
    }),
  )

  // Run serially in document order. Within each element, run directives in
  // array order so the order provided is the order they execute.
  for (const r of resolved) {
    if (!r) continue
    for (const { fn, props } of r.directives) {
      if (typeof fn === 'function') fn(r.el, ...props)
    }
  }
}

type ParsedDirective = { name: string; props?: any[] }

function parseDirectives(el: Element): ParsedDirective[] {
  const result: ParsedDirective[] = []

  for (const attr of ['data-directive', 'data-directives']) {
    const raw = el.getAttribute(attr)
    if (!raw) continue

    const parsed = parseDirectivesAttr(raw)
    if (parsed) result.push(...parsed)
    else console.warn(`Invalid ${attr}: ${raw}`, el)
  }

  return result
}

function parseDirectivesAttr(raw: string): ParsedDirective[] | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    // JSX attribute coercion turns `[a, b]` into `a.toString() + ',' + b.toString()`
    // — comma-joined with no outer brackets. Wrap and retry.
    try {
      parsed = JSON.parse(`[${raw}]`)
    } catch {
      return null
    }
  }

  if (!Array.isArray(parsed)) parsed = [parsed]

  return (parsed as unknown[]).filter(
    (item): item is ParsedDirective =>
      !!item && typeof item === 'object' && typeof (item as ParsedDirective).name === 'string',
  )
}
