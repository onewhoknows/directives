// directives/src/index.ts


/**
 * Run directives across the entire document on initial page load
 */
export function runDirectivesOnPageLoad() {
  const run = () => {
    const elements = document.querySelectorAll<Element>('[data-directive]')
    processElements(elements)
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true })
  } else {
    run()
  }
}



/**
 * Run directives on demand for a dynamically added root elements children
 */
export async function runDirectivesOnDemand(root: Document | Element = document) {
  const elements: Element[] = []

  // Find all descendant elements with the directive
  const descendants = root.querySelectorAll<Element>('[data-directive]')

  for (const el of descendants) {
    elements.push(el)
  }

  await processElements(elements)
}



type DirectiveFn = (element: Element, ...args: any[]) => void


// Root-absolute: resolved against the consumer's Vite root, not this file's location.
// Works from node_modules, from a symlink, from pnpm's nested layout — anywhere.
const directiveModules = import.meta.glob<{ default: DirectiveFn }>(
  [
    '/**/*.directive.{ts,tsx}',
    '!**/node_modules/**',
    '!**/.git/**',
  ],
  { eager: false },
)



/* Cache the registry so we don't rebuild it on every onDemand call */
let registryCache: Record<string, () => Promise<{ default: DirectiveFn }>> | null = null



function getRegistry() {
  if (registryCache) return registryCache

  const registry: Record<string, () => Promise<{ default: DirectiveFn }>> = {}

  for (const path in directiveModules) {
    const fileName = path.split('/').pop() || ''
    const name = fileName.replace(/\.directive\.(ts|tsx)$/, '')

    if (name) {
      const mod = directiveModules[path]

      if (mod) {
        registry[name] = mod
      }
    }
  }

  registryCache = registry
  return registry
}



async function processElements(elements: Iterable<Element>) {
  const registry = getRegistry()
  const arr = Array.from(elements)

  // resolve every directive module in parallel.
  const resolved = await Promise.all(
    arr.map(async el => {
      const raw = el.getAttribute('data-directive')
      if (!raw) return null

      let parsed: { name: string; args: any[] }
      try {
        parsed = JSON.parse(raw)
      } catch {
        console.warn(`Invalid JSON in data-directive: ${raw}`, el)
        return null
      }

      const loader = registry[parsed.name]
      if (!loader) {
        console.warn(`Directive "${parsed.name}" not found for element`, el)
        return null
      }

      const mod = await loader()
      return { el, fn: mod.default, args: parsed.args ?? [] }
    })
  )

  // run serially in document order so parent directives finish before their descendants' directives begin).
  for (const r of resolved) {
    if (r && typeof r.fn === 'function') r.fn(r.el, ...r.args)
  }
}
