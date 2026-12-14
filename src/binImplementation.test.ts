// directives/src/binImplementation.test.ts

import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest'

const { mockGenerate, mockResolveConfig, mockPathToFileURL } = vi.hoisted(() => ({
  mockGenerate: vi.fn(),
  mockResolveConfig: vi.fn(),
  mockPathToFileURL: vi.fn(),
}))

vi.mock('./pluginScript.ts', () => ({
  generate: mockGenerate,
  resolveConfig: mockResolveConfig,
  defaultConfig: {
    include: ['src'],
    exclude: [],
    outDir: '.directives',
    external: {},
  },
}))

vi.mock('node:fs', () => {
  const existsSync = vi.fn()
  return { existsSync, default: { existsSync } }
})

vi.mock('node:url', () => ({
  pathToFileURL: mockPathToFileURL,
}))

import fs from 'node:fs'
import { binRun } from './binImplementation.ts'

const mockedExistsSync = vi.mocked(fs.existsSync)

function toDataModuleUrl(code: string): URL {
  return new URL(`data:text/javascript,${encodeURIComponent(code)}`)
}

let logSpy: MockInstance

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(process, 'cwd').mockReturnValue('/test-root')
  mockResolveConfig.mockReturnValue({
    include: ['src'],
    exclude: [],
    outDir: '.directives',
    external: {},
  })
  mockGenerate.mockReturnValue([{ name: 'a', filePath: '/a.directive.ts' }])
  logSpy = vi.spyOn(console, 'log').mockImplementation(() => { })
  mockPathToFileURL.mockImplementation(() => toDataModuleUrl('export default {}'))
})

afterEach(() => {
  logSpy.mockRestore()
})

describe('binRun — no config file', () => {
  it('passes an empty object to resolveConfig when no config file exists', async () => {
    mockedExistsSync.mockReturnValue(false)

    await binRun()

    expect(mockResolveConfig).toHaveBeenCalledWith({})
    expect(mockPathToFileURL).not.toHaveBeenCalled()
  })

  it('falls back to empty config and logs a summary', async () => {
    mockedExistsSync.mockReturnValue(false)

    await binRun()

    expect(mockResolveConfig).toHaveBeenCalledWith({})
    expect(mockGenerate).toHaveBeenCalledTimes(1)
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('✅ @onewhoknows/directives'))
  })

  it('prints local directive count and outDir', async () => {
    mockedExistsSync.mockReturnValue(false)

    await binRun()

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('1 local'))
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('→ .directives'))
  })

  it('omits the external count when there are none', async () => {
    mockedExistsSync.mockReturnValue(false)

    await binRun()

    expect(logSpy).toHaveBeenCalledWith(expect.not.stringContaining('external'))
  })

  it('includes the external count when there are some', async () => {
    mockedExistsSync.mockReturnValue(false)
    mockResolveConfig.mockReturnValue({
      include: ['src'],
      exclude: [],
      outDir: '.directives',
      external: { '@pkg': ['x', 'y'] },
    })

    await binRun()

    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('2 external'))
  })
})

describe('binRun — config file loading', () => {
  it('loads default export when a config file exists', async () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockPathToFileURL.mockReturnValueOnce(
      toDataModuleUrl('export default { include: ["custom"], outDir: "gen" }'),
    )

    await binRun()

    expect(mockResolveConfig).toHaveBeenCalledWith({ include: ['custom'], outDir: 'gen' })
  })

  it('falls back to the module object when default export is missing', async () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockPathToFileURL.mockReturnValueOnce(
      toDataModuleUrl('export const include = ["cjs-style"]'),
    )

    await binRun()

    expect(mockResolveConfig).toHaveBeenCalledWith(
      expect.objectContaining({ include: ['cjs-style'] }),
    )
  })

  it('throws a helpful error for .ts ERR_UNKNOWN_FILE_EXTENSION', async () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockPathToFileURL.mockReturnValueOnce(
      toDataModuleUrl(
        'const err = new Error("simulated"); err.code = "ERR_UNKNOWN_FILE_EXTENSION"; throw err;',
      ),
    )

    await expect(binRun()).rejects.toThrow(/Cannot load directives\.config\.ts/)
  })

  it('rethrows ERR_UNKNOWN_FILE_EXTENSION verbatim for non-.ts candidates', async () => {
    // .ts -> false, .mts -> true
    mockedExistsSync.mockReturnValueOnce(false).mockReturnValueOnce(true)
    mockPathToFileURL.mockReturnValueOnce(
      toDataModuleUrl(
        'const err = new Error("mts-unknown-ext"); err.code = "ERR_UNKNOWN_FILE_EXTENSION"; throw err;',
      ),
    )

    await expect(binRun()).rejects.toThrow('mts-unknown-ext')
  })

  it('rethrows other errors verbatim', async () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockPathToFileURL.mockReturnValueOnce(toDataModuleUrl('throw new Error("boom")'))

    await expect(binRun()).rejects.toThrow('boom')
  })

  it('skips files that do not exist and tries the next candidate', async () => {
    // .ts, .mts, .js -> false; .mjs -> true
    mockedExistsSync
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(false)
      .mockReturnValueOnce(true)

    mockPathToFileURL.mockImplementation((p: string) => {
      if (p.endsWith('directives.config.mjs')) {
        return toDataModuleUrl('export default { include: ["from-mjs"] }')
      }
      return toDataModuleUrl('export default {}')
    })

    await binRun()

    expect(mockResolveConfig).toHaveBeenCalledWith({ include: ['from-mjs'] })
  })

  it('passes loaded config into resolveConfig and generate', async () => {
    mockedExistsSync.mockReturnValueOnce(true)
    mockPathToFileURL.mockReturnValueOnce(
      toDataModuleUrl('export default { include: ["custom"], outDir: "gen" }'),
    )
    mockResolveConfig.mockReturnValue({
      include: ['custom'],
      exclude: [],
      outDir: 'gen',
      external: {},
    })

    await binRun()

    expect(mockResolveConfig).toHaveBeenCalledWith({ include: ['custom'], outDir: 'gen' })
    expect(mockGenerate).toHaveBeenCalledWith({
      include: ['custom'],
      exclude: [],
      outDir: 'gen',
      external: {},
    })
  })
})
