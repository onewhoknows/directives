// directives/src/cli.ts

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { generate, resolveConfig, type DirectivesConfig } from './pluginScript.ts'

async function loadConfig(): Promise<Partial<DirectivesConfig>> {
  for (const name of ['directives.config.ts', 'directives.config.js', 'directives.config.mjs']) {
    const p = path.resolve(process.cwd(), name)
    if (fs.existsSync(p)) {
      const mod = await import(pathToFileURL(p).href)
      return mod.default ?? {}
    }
  }
  return {}
}

const cfg = resolveConfig(await loadConfig())
const ds = generate(cfg)
console.log(`✅ @onewhoknows/directives — ${ds.length} directives → ${cfg.outDir}`)
