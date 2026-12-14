// directives/src/binImplementation.ts

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { generate, resolveConfig, type DirectivesConfig } from './pluginScript.ts'

const CONFIG_FILES = [
  'directives.config.ts',
  'directives.config.mts',
  'directives.config.js',
  'directives.config.mjs',
] as const

export async function binRun(): Promise<void> {
  const cfg = resolveConfig(await loadConfig())
  const ds = generate(cfg)
  const externalCount = Object.values(cfg.external).reduce((n, arr) => n + arr.length, 0)

  console.log(
    `✅ @onewhoknows/directives — ${ds.length} local` +
    (externalCount ? `, ${externalCount} external` : '') +
    ` → ${cfg.outDir}`,
  )
}

async function loadConfig(): Promise<Partial<DirectivesConfig>> {
  for (const name of CONFIG_FILES) {
    const p = path.resolve(process.cwd(), name)
    if (!fs.existsSync(p)) continue

    try {
      const mod = await import(pathToFileURL(p).href)
      // ESM: mod.default. CJS-in-ESM (rare): mod itself. Defensive fallback.
      return (mod.default ?? mod) as Partial<DirectivesConfig>
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code
      if (name.endsWith('.ts') && code === 'ERR_UNKNOWN_FILE_EXTENSION') {
        throw new Error(
          `[@onewhoknows/directives] Cannot load ${name}: this Node ` +
          `(${process.version}) has no native TypeScript support.\n` +
          `Upgrade to Node ≥22.18 / ≥23.6, or use directives.config.js.`,
        )
      }
      throw err
    }
  }
  return {}
}
