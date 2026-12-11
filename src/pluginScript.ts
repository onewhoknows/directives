// directives/src/pluginScript.ts

import fs from 'node:fs'
import path from 'node:path'

export type Directive = { name: string; filePath: string }

export type DirectivesConfig = {
  include: string[]                       // dirs to scan, relative to cwd
  exclude: string[]                       // dir *names* to skip anywhere in the tree
  outDir: string                          // generated helpers, relative to cwd
  external: Record<string, string[]>      // package → directive names
}

export const defaultConfig: DirectivesConfig = {
  include: ['src'],
  exclude: [],
  outDir: '.directives',
  external: {},
}

export function resolveConfig(partial: Partial<DirectivesConfig> = {}): DirectivesConfig {
  return {
    include: partial.include ?? defaultConfig.include,
    exclude: [...new Set([...defaultConfig.exclude, ...(partial.exclude ?? [])])],
    outDir: partial.outDir ?? defaultConfig.outDir,
    external: { ...defaultConfig.external, ...(partial.external ?? {}) },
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
    } else if (/\.directive\.ts$/.test(entry.name)) {
      results.push({
        name: entry.name.replace(/\.directive\.ts$/, ''),
        filePath: fullPath,
      })
    }
  }
  return results
}

export function collectDirectives(
  cfg: DirectivesConfig,
  cwd: string = process.cwd(),
): Directive[] {
  const byName = new Map<string, Directive>()

  for (const dir of cfg.include) {
    const abs = path.resolve(cwd, dir)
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

function generateIndexJS(ds: Directive[], cfg: DirectivesConfig, outDirAbs: string): string {
  let code = `// Auto-generated – do not edit\n\n`

  // Typed emitters: JSON-string helper per directive
  for (const { name } of ds) {
    code += `export function ${name}(...args) {\n`
    code += `  return JSON.stringify({ name: ${JSON.stringify(name)}, args })\n`
    code += `}\n\n`
  }

  // Registry: name → lazy loader. Local + external merged, single source of truth.
  code += `export const directives = {\n`

  for (const { name, filePath } of ds) {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, '/')
    if (!rel.startsWith('.')) rel = './' + rel
    code += `  ${JSON.stringify(name)}: () => import(${JSON.stringify(rel)}),\n`
  }

  for (const [pkg, names] of Object.entries(cfg.external)) {
    for (const name of names) {
      code += `  ${JSON.stringify(name)}: () =>\n`
      code += `    import(${JSON.stringify(pkg)}).then((m) => {\n`
      code += `      if (typeof m[${JSON.stringify(name)}] !== 'function') {\n`
      code += `        throw new Error(\n`
      code += `          '[@onewhoknows/directives] Directive "' + ${JSON.stringify(name)} +\n`
      code += `          '" not found in package "' + ${JSON.stringify(pkg)} + '". ' +\n`
      code += `          'Check the "external" field in directives.config.ts.'\n`
      code += `        )\n`
      code += `      }\n`
      code += `      return { default: m[${JSON.stringify(name)}] }\n`
      code += `    }),\n`
    }
  }

  code += `}\n`
  return code
}

function generateIndexDTS(ds: Directive[], outDirAbs: string): string {
  let decl = `// Auto-generated – do not edit\n\n`
  decl += `type DirectiveFn = (element: Element, ...args: any[]) => void\n`
  decl += `type DirectiveLoader = () => Promise<{ default: DirectiveFn }>\n`
  decl += `type DirectiveArgs<T> = Parameters<T> extends [any, ...infer Rest] ? Rest : never\n\n`

  // Relative to the OUTPUT FILE, not process.cwd().
  for (const { name, filePath } of ds) {
    let rel = path.relative(outDirAbs, filePath).replace(/\\/g, '/').replace(/\.ts$/, '')
    if (!rel.startsWith('.')) rel = './' + rel
    decl += `import type { default as ${name}Directive } from '${rel}'\n`
  }

  decl += `\n`
  for (const { name } of ds) {
    decl += `/** @see {@link ${name}Directive} */\n`
    decl += `export declare function ${name}(...args: DirectiveArgs<typeof ${name}Directive>): string\n`
  }

  decl += `\nexport declare const directives: Record<string, DirectiveLoader>\n`
  return decl
}

export function writeGeneratedFiles(
  ds: Directive[],
  cfg: DirectivesConfig,
  cwd: string = process.cwd(),
) {
  const outDirAbs = path.resolve(cwd, cfg.outDir)
  fs.mkdirSync(outDirAbs, { recursive: true })
  fs.writeFileSync(path.join(outDirAbs, 'index.js'), generateIndexJS(ds, cfg, outDirAbs), 'utf-8')
  fs.writeFileSync(path.join(outDirAbs, 'index.d.ts'), generateIndexDTS(ds, outDirAbs), 'utf-8')
}

export function generate(cfg: DirectivesConfig, cwd: string = process.cwd()): Directive[] {
  const ds = collectDirectives(cfg, cwd)
  writeGeneratedFiles(ds, cfg, cwd)
  return ds
}
