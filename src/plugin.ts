// directives/src/plugin.ts

import path from 'node:path'
import type { Plugin } from 'vite'
import { generate, resolveConfig, type DirectivesConfig } from './pluginScript.ts'

export type { DirectivesConfig }

const PKG = '@onewhoknows/directives'
const isDirectiveFile = (file: string) => /\.directive\.(ts|tsx)$/.test(file)

export default function directivesPlugin(partial: Partial<DirectivesConfig> = {}): Plugin {
  const cfg = resolveConfig(partial)
  let root = process.cwd()

  const run = () => generate(cfg)

  return {
    name: 'directives-gen',
    enforce: 'pre',

    config(userConfig) {
      if (userConfig.root) root = path.resolve(userConfig.root)
      return {
        // CRITICAL: never pre-bundle raw TS that contains import.meta.glob
        optimizeDeps: { exclude: [PKG] },
        ssr: { noExternal: [PKG] },
      }
    },

    configResolved(config) {
      root = config.root
      run()
    },

    buildStart() {
      run()
    },

    handleHotUpdate({ file, server }) {
      if (!isDirectiveFile(file) || file.includes('node_modules')) return

      const segments = file.split(path.sep)
      if (segments.some((s) => cfg.exclude.includes(s))) return

      run()

      // 1) generated helper modules (index.js / index.d.ts)
      const outAbs = path.resolve(root, cfg.outDir)
      for (const name of ['index.js', 'index.d.ts']) {
        const mod = server.moduleGraph.getModuleById(path.join(outAbs, name))
        if (mod) server.moduleGraph.invalidateModule(mod)
      }

      // 2) the package's glob importer — module-level registryCache must reset
      for (const mod of server.moduleGraph.idToModuleMap.values()) {
        const id = mod.id?.replace(/\\/g, '/')
        if (id?.includes(`${PKG}/src/index.ts`)) {
          server.moduleGraph.invalidateModule(mod)
        }
      }
    },
  }
}
