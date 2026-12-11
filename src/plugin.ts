// directives/src/plugin.ts

import path from 'node:path'
import type { Plugin, ViteDevServer } from 'vite'
import { generate, resolveConfig, type DirectivesConfig } from './pluginScript.ts'

export type { DirectivesConfig }

const PKG = '@onewhoknows/directives'
const isDirectiveFile = (file: string) => /\.directive\.ts$/.test(file)

export default function directivesPlugin(partial: Partial<DirectivesConfig> = {}): Plugin {
  const cfg = resolveConfig(partial)
  let root = process.cwd()

  const run = () => generate(cfg, root)

  const shouldHandle = (file: string): boolean => {
    if (!isDirectiveFile(file)) return false
    const normalized = file.replace(/\\/g, '/')
    if (normalized.includes('/node_modules/')) return false
    if (normalized.split('/').some((s) => cfg.exclude.includes(s))) return false

    // Only regenerate for files inside one of the include dirs.
    return cfg.include.some((dir) => {
      const dirAbs = path.resolve(root, dir).replace(/\\/g, '/')
      return normalized.startsWith(dirAbs + '/')
    })
  }

  const invalidateGenerated = (server: ViteDevServer) => {
    const outAbs = path.resolve(root, cfg.outDir)
    for (const name of ['index.js', 'index.d.ts']) {
      const mod = server.moduleGraph.getModuleById(path.join(outAbs, name))
      if (mod) server.moduleGraph.invalidateModule(mod)
    }
  }

  return {
    name: 'directives-gen',
    enforce: 'pre',

    // TODO: removable once src/index.ts is compiled to dist/index.js
    // (no more import.meta.glob → no need to opt out of pre-bundling).
    config() {
      return {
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

    configureServer(server) {
      const handler = (file: string) => {
        if (!shouldHandle(file)) return
        run()
        invalidateGenerated(server)
      }
      // New / removed directive files — Vite's default HMR only fires for
      // existing modules, so these need explicit handling.
      server.watcher.on('add', handler)
      server.watcher.on('unlink', handler)
    },

    handleHotUpdate({ file, server }) {
      if (!shouldHandle(file)) return
      run()
      invalidateGenerated(server)
    },
  }
}
