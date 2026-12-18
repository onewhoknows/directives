// directives/src/pluginScript.ts

import fs from 'node:fs'
import path from 'node:path'

export type Directive = { name: string; filePath: string }

export type DirectivesConfig = {
  include: string[]
  exclude: string[]
  outDir: string
  external: Record<string, string[]>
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
  const emitters = ds
    .map(({ name }) => `export function ${name}(...props) {
  return JSON.stringify({ name: ${JSON.stringify(name)}, props })
}`)
    .join('\n\n')

  const loaders = [
    ...ds.map(({ name, filePath }) => {
      let rel = path.relative(outDirAbs, filePath).replace(/\\/g, '/')
      if (!rel.startsWith('.')) rel = './' + rel
      return `  ${JSON.stringify(name)}: () => import(${JSON.stringify(rel)}),`
    }),
    ...Object.entries(cfg.external).flatMap(([pkg, names]) =>
      names.map((name) => `  ${JSON.stringify(name)}: () =>
    import(${JSON.stringify(pkg)}).then((m) => {
      if (typeof m[${JSON.stringify(name)}] !== 'function') {
        throw new Error(
          '[@onewhoknows/directives] Directive "' + ${JSON.stringify(name)} +
          '" not found in package "' + ${JSON.stringify(pkg)} + '". ' +
          'Check the "external" field in directives.config.ts.'
        )
      }
      return { default: m[${JSON.stringify(name)}] }
    }),`)
    ),
  ].join('\n')

  return `// Auto-generated - do not edit

${emitters}

export const directives = {
${loaders}
}
`
}

function generateIndexDTS(ds: Directive[], outDirAbs: string): string {
  const imports = ds
    .map(({ name, filePath }) => {
      let rel = path.relative(outDirAbs, filePath).replace(/\\/g, '/').replace(/\.ts$/, '')
      if (!rel.startsWith('.')) rel = './' + rel
      return `import type { default as ${name}Directive } from '${rel}'`
    })
    .join('\n')

  const emitters = ds
    .map(({ name }) =>
      `/** @see {@link ${name}Directive} */\n` +
      `export declare function ${name}(...props: DirectiveArgs<typeof ${name}Directive>): string`
    )
    .join('\n\n')

  return `// Auto-generated - do not edit

type DirectiveFn = (element: Element, ...props: any[]) => void
type DirectiveLoader = () => Promise<{ default: DirectiveFn }>
type DirectiveArgs<T extends (...args: any[]) => any> = Parameters<T> extends [any, ...infer Rest] ? Rest : never

${imports}

${emitters}

export declare const directives: Record<string, DirectiveLoader>
`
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