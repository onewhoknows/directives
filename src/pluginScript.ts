// directives/src/pluginScript.ts

import fs from 'fs'
import path from 'path'

export type Directive = { name: string; filePath: string }

export type DirectivesConfig = {
  include: string[]   // dirs to scan, relative to cwd
  exclude: string[]   // dir *names* to skip anywhere in the tree
  outDir: string      // generated helpers, relative to cwd
}

export const defaultConfig: DirectivesConfig = {
  include: ['.'],
  exclude: ['node_modules', '.git', 'dist', '.wrangler', '.directives'],
  outDir: '.directives',
}

export function resolveConfig(partial: Partial<DirectivesConfig> = {}): DirectivesConfig {
  return {
    include: partial.include ?? defaultConfig.include,
    exclude: [...new Set([...defaultConfig.exclude, ...(partial.exclude ?? [])])],
    outDir: partial.outDir ?? defaultConfig.outDir,
  }
}

export function findDirectives(srcDir: string, exclude: string[]): Directive[] {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(srcDir, { withFileTypes: true })
  } catch {
    return []
  }

  const results: Directive[] = []
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const fullPath = path.join(srcDir, entry.name)

    if (entry.isDirectory()) {
      if (exclude.includes(entry.name)) continue
      results.push(...findDirectives(fullPath, exclude))
    } else if (/\.directive\.(ts|tsx)$/.test(entry.name)) {
      results.push({
        name: entry.name.replace(/\.directive\.(ts|tsx)$/, ''),
        filePath: fullPath,
      })
    }
  }
  return results
}

export function collectDirectives(cfg: DirectivesConfig): Directive[] {
  const byName = new Map<string, Directive>()

  for (const dir of cfg.include) {
    const abs = path.resolve(process.cwd(), dir)
    if (!fs.existsSync(abs)) continue
    for (const d of findDirectives(abs, cfg.exclude)) {
      const prev = byName.get(d.name)
      if (prev) {
        console.warn(`[directives] duplicate "${d.name}": ${prev.filePath} vs ${d.filePath}`)
      }
      byName.set(d.name, d)
    }
  }
  return [...byName.values()]
}

function generateIndexJS(ds: Directive[]): string {
  let code = `// Auto-generated – do not edit\n\n`
  for (const { name } of ds) {
    code += `export function ${name}(...args) {\n`
    code += `  return JSON.stringify({ name: '${name}', args })\n`
    code += `}\n\n`
  }
  return code
}

function generateIndexDTS(ds: Directive[], outDirAbs: string): string {
  let decl = `// Auto-generated – do not edit\n\n`
  decl += `type DirectiveArgs<T> = Parameters<T> extends [any, ...infer Rest] ? Rest : never\n\n`

  // Relative to the OUTPUT FILE, not process.cwd(). This is the part that
  // silently generated broken imports before.
  for (const { name, filePath } of ds) {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, '/').replace(/\.(ts|tsx)$/, '')
    if (!rel.startsWith('.')) rel = './' + rel
    decl += `import type { default as ${name}Directive } from '${rel}'\n`
  }

  decl += `\n`
  for (const { name } of ds) {
    decl += `/** @see {@link ${name}Directive} */\n`
    decl += `export declare function ${name}(...args: DirectiveArgs<typeof ${name}Directive>): string\n`
  }
  return decl
}

export function writeGeneratedFiles(ds: Directive[], cfg: DirectivesConfig) {
  const outDirAbs = path.resolve(process.cwd(), cfg.outDir)
  fs.mkdirSync(outDirAbs, { recursive: true })
  fs.writeFileSync(path.join(outDirAbs, 'index.js'), generateIndexJS(ds), 'utf-8')
  fs.writeFileSync(path.join(outDirAbs, 'index.d.ts'), generateIndexDTS(ds, outDirAbs), 'utf-8')
}

export function generate(cfg: DirectivesConfig): Directive[] {
  const ds = collectDirectives(cfg)
  if (ds.length) writeGeneratedFiles(ds, cfg)
  return ds
}
