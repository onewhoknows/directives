// directives/src/pluginScript.test.ts

import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest'

vi.mock('node:fs', () => {
  const mocks = {
    readdirSync: vi.fn(),
    existsSync: vi.fn(),
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
  }
  return { ...mocks, default: mocks }
})

import fs from 'node:fs'
import path from 'node:path'
import {
  defaultConfig,
  resolveConfig,
  findDirectives,
  collectDirectives,
  writeGeneratedFiles,
  generate,
} from './pluginScript'

const mockedReaddirSync = vi.mocked(fs.readdirSync)
const mockedExistsSync = vi.mocked(fs.existsSync)
const mockedMkdirSync = vi.mocked(fs.mkdirSync)
const mockedWriteFileSync = vi.mocked(fs.writeFileSync)

let warnSpy: MockInstance

beforeEach(() => {
  vi.clearAllMocks()
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => { })
})

afterEach(() => {
  warnSpy.mockRestore()
})

function dirent(name: string, isDir: boolean): fs.Dirent {
  return { name, isDirectory: () => isDir } as unknown as fs.Dirent
}

function writtenFile(suffix: string): string {
  const call = mockedWriteFileSync.mock.calls.find(
    ([p]) => typeof p === 'string' && p.endsWith(suffix),
  )
  if (!call) throw new Error(`No writeFileSync call for ${suffix}`)
  return call[1] as string
}

describe('resolveConfig', () => {
  it('returns defaults when called with no arguments', () => {
    expect(resolveConfig()).toEqual(defaultConfig)
  })

  it('overrides include', () => {
    expect(resolveConfig({ include: ['app'] }).include).toEqual(['app'])
  })

  it('merges exclude with defaults', () => {
    expect(resolveConfig({ exclude: ['fixtures'] }).exclude).toEqual(['fixtures'])
  })

  it('deduplicates exclude', () => {
    expect(resolveConfig({ exclude: ['a', 'a', 'b'] }).exclude).toEqual(['a', 'b'])
  })

  it('overrides outDir', () => {
    expect(resolveConfig({ outDir: 'gen' }).outDir).toBe('gen')
  })

  it('overrides external', () => {
    expect(resolveConfig({ external: { '@pkg': ['a'] } }).external).toEqual({ '@pkg': ['a'] })
  })

  it('keeps other defaults when only one field is overridden', () => {
    const cfg = resolveConfig({ outDir: 'custom' })
    expect(cfg.include).toEqual(['src'])
    expect(cfg.external).toEqual({})
  })
})

describe('findDirectives', () => {
  it('finds .directive.ts files at the root', () => {
    mockedReaddirSync.mockReturnValueOnce([
      dirent('foo.directive.ts', false),
      dirent('bar.directive.ts', false),
    ] as any)

    expect(findDirectives('/root', [])).toEqual([
      { name: 'foo', filePath: path.join('/root', 'foo.directive.ts') },
      { name: 'bar', filePath: path.join('/root', 'bar.directive.ts') },
    ])
  })

  it('ignores non-directive .ts files', () => {
    mockedReaddirSync.mockReturnValueOnce([
      dirent('util.ts', false),
      dirent('index.ts', false),
    ] as any)

    expect(findDirectives('/root', [])).toEqual([])
  })

  it('recurses into subdirectories', () => {
    mockedReaddirSync
      .mockReturnValueOnce([dirent('sub', true)] as any)
      .mockReturnValueOnce([dirent('foo.directive.ts', false)] as any)

    expect(findDirectives('/root', [])).toEqual([
      { name: 'foo', filePath: path.join('/root', 'sub', 'foo.directive.ts') },
    ])
  })

  it('skips directories named in exclude', () => {
    mockedReaddirSync.mockReturnValueOnce([
      dirent('fixtures', true),
      dirent('foo.directive.ts', false),
    ] as any)

    const result = findDirectives('/root', ['fixtures'])
    expect(result).toEqual([
      { name: 'foo', filePath: path.join('/root', 'foo.directive.ts') },
    ])
    expect(mockedReaddirSync).toHaveBeenCalledTimes(1)
  })

  it('skips hidden directories (starting with .)', () => {
    mockedReaddirSync.mockReturnValueOnce([
      dirent('.hidden', true),
      dirent('foo.directive.ts', false),
    ] as any)

    expect(findDirectives('/root', [])).toEqual([
      { name: 'foo', filePath: path.join('/root', 'foo.directive.ts') },
    ])
  })

  it('returns [] when the directory cannot be read', () => {
    mockedReaddirSync.mockImplementationOnce(() => {
      throw new Error('ENOENT')
    })

    expect(findDirectives('/missing', [])).toEqual([])
  })
})

describe('collectDirectives', () => {
  it('collects directives from one include dir', () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockedReaddirSync.mockReturnValueOnce([dirent('a.directive.ts', false)] as any)

    const cfg = resolveConfig({ include: ['src'] })
    const result = collectDirectives(cfg, '/root')

    expect(result).toEqual([
      { name: 'a', filePath: path.join('/root', 'src', 'a.directive.ts') },
    ])
  })

  it('skips include dirs that do not exist', () => {
    mockedExistsSync.mockReturnValueOnce(false)

    const cfg = resolveConfig({ include: ['nonexistent'] })
    const result = collectDirectives(cfg, '/root')

    expect(result).toEqual([])
    expect(mockedReaddirSync).not.toHaveBeenCalled()
  })

  it('collects from multiple include dirs', () => {
    mockedExistsSync.mockReturnValueOnce(true).mockReturnValueOnce(true)
    mockedReaddirSync
      .mockReturnValueOnce([dirent('a.directive.ts', false)] as any)
      .mockReturnValueOnce([dirent('b.directive.ts', false)] as any)

    const cfg = resolveConfig({ include: ['one', 'two'] })
    const result = collectDirectives(cfg, '/root')

    expect(result.map((d) => d.name)).toEqual(['a', 'b'])
  })

  it('warns and uses the last definition when duplicate names appear', () => {
    mockedExistsSync.mockReturnValueOnce(true).mockReturnValueOnce(true)
    mockedReaddirSync
      .mockReturnValueOnce([dirent('dup.directive.ts', false)] as any)
      .mockReturnValueOnce([dirent('dup.directive.ts', false)] as any)

    const cfg = resolveConfig({ include: ['one', 'two'] })
    const result = collectDirectives(cfg, '/root')

    expect(result).toHaveLength(1)
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('duplicate'))
  })

  it('defaults cwd to process.cwd()', () => {
    mockedExistsSync.mockReturnValueOnce(false)
    collectDirectives(resolveConfig({ include: ['src'] }))
    expect(mockedExistsSync).toHaveBeenCalledWith(path.resolve(process.cwd(), 'src'))
  })
})

describe('writeGeneratedFiles', () => {
  it('creates the outDir and writes index.js + index.d.ts', () => {
    const cfg = resolveConfig({ outDir: '.directives' })
    const ds = [
      { name: 'foo', filePath: '/root/src/foo.directive.ts' },
      { name: 'bar', filePath: '/root/src/bar.directive.ts' },
    ]

    writeGeneratedFiles(ds, cfg, '/root')

    expect(mockedMkdirSync).toHaveBeenCalledWith(
      path.resolve('/root', '.directives'),
      { recursive: true },
    )
    expect(mockedWriteFileSync).toHaveBeenCalledTimes(2)
  })

  it('emits a JSON-string emitter per directive', () => {
    const cfg = resolveConfig({ outDir: '.directives' })
    const ds = [{ name: 'foo', filePath: '/root/src/foo.directive.ts' }]

    writeGeneratedFiles(ds, cfg, '/root')

    const js = writtenFile('index.js')
    expect(js).toContain('export function foo(...props)')
    expect(js).toContain('JSON.stringify({ name: "foo", props })')
  })

  it('emits local loaders with relative import paths', () => {
    const cfg = resolveConfig({ outDir: '.directives' })
    const ds = [{ name: 'foo', filePath: '/root/src/foo.directive.ts' }]

    writeGeneratedFiles(ds, cfg, '/root')

    const js = writtenFile('index.js')
    expect(js).toContain('"foo": () => import("../src/foo.directive.ts")')
  })

  it('adds ./ prefix when the directive file is under outDir', () => {
    const cfg = resolveConfig({ outDir: '.' })
    const ds = [{ name: 'foo', filePath: '/root/sub/foo.directive.ts' }]

    writeGeneratedFiles(ds, cfg, '/root')

    const js = writtenFile('index.js')
    expect(js).toContain('import("./sub/foo.directive.ts")')
  })

  it('emits external loaders with error handling', () => {
    const cfg = resolveConfig({
      outDir: '.directives',
      external: { '@pkg': ['extDir'] },
    })

    writeGeneratedFiles([], cfg, '/root')

    const js = writtenFile('index.js')
    expect(js).toContain('"extDir": () =>')
    expect(js).toContain('import("@pkg")')
    expect(js).toContain('not found in package')
  })

  it('emits declare function lines in index.d.ts', () => {
    const cfg = resolveConfig({ outDir: '.directives' })
    const ds = [{ name: 'foo', filePath: '/root/src/foo.directive.ts' }]

    writeGeneratedFiles(ds, cfg, '/root')

    const dts = writtenFile('index.d.ts')
    expect(dts).toContain('import type { default as fooDirective } from ')
    expect(dts).toContain('export declare function foo')
    expect(dts).toContain('export declare const directives:')
  })

  it('adds ./ prefix in index.d.ts when the file is under outDir', () => {
    const cfg = resolveConfig({ outDir: '.' })
    const ds = [{ name: 'foo', filePath: '/root/sub/foo.directive.ts' }]

    writeGeneratedFiles(ds, cfg, '/root')

    const dts = writtenFile('index.d.ts')
    expect(dts).toContain("from './sub/foo.directive'")
  })
})

describe('generate', () => {
  it('runs collectDirectives and writeGeneratedFiles end-to-end', () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockedReaddirSync.mockReturnValueOnce([dirent('foo.directive.ts', false)] as any)

    const cfg = resolveConfig({ include: ['src'] })
    const ds = generate(cfg, '/root')

    expect(ds).toHaveLength(1)
    expect(ds[0]?.name).toBe('foo')
    expect(mockedWriteFileSync).toHaveBeenCalledTimes(2)
  })

  it('writes generated files even when there are zero directives (empty registry)', () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockedReaddirSync.mockReturnValueOnce([] as any)

    const cfg = resolveConfig({ include: ['src'] })
    const ds = generate(cfg, '/root')

    expect(ds).toEqual([])
    expect(mockedWriteFileSync).toHaveBeenCalledTimes(2)
  })
})
