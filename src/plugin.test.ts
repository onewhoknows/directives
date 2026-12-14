// directives/src/plugin.test.ts

import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest'

const { mockGenerate, mockResolveConfig } = vi.hoisted(() => ({
  mockGenerate: vi.fn(),
  mockResolveConfig: vi.fn(),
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

import directivesPlugin from './plugin'

let cwdSpy: MockInstance

beforeEach(() => {
  vi.clearAllMocks()
  mockResolveConfig.mockImplementation((partial: any = {}) => ({
    include: partial.include ?? ['src'],
    exclude: [...(partial.exclude ?? [])],
    outDir: partial.outDir ?? '.directives',
    external: { ...(partial.external ?? {}) },
  }))
  cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue('/default-root')
})

afterEach(() => {
  cwdSpy.mockRestore()
})

function makeServer() {
  const watcher = { on: vi.fn() }
  const moduleGraph = {
    getModuleById: vi.fn(),
    invalidateModule: vi.fn(),
  }
  return { watcher, moduleGraph }
}

function getAddHandler(server: { watcher: { on: MockInstance } }) {
  return server.watcher.on.mock.calls.find(([e]) => e === 'add')![1] as (file: string) => void
}

function getUnlinkHandler(server: { watcher: { on: MockInstance } }) {
  return server.watcher.on.mock.calls.find(([e]) => e === 'unlink')![1] as (file: string) => void
}

describe('directivesPlugin', () => {
  it('returns a plugin with the expected shape', () => {
    const plugin = directivesPlugin()
    expect(plugin.name).toBe('directives-gen')
    expect(plugin.enforce).toBe('pre')
    expect(typeof plugin.configResolved).toBe('function')
    expect(typeof plugin.buildStart).toBe('function')
    expect(typeof plugin.configureServer).toBe('function')
    expect(typeof plugin.handleHotUpdate).toBe('function')
  })

  it('passes the partial config through resolveConfig', () => {
    directivesPlugin({ include: ['custom'] })
    expect(mockResolveConfig).toHaveBeenCalledWith({ include: ['custom'] })
  })

  it('configResolved updates root and runs generate', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    expect(mockGenerate).toHaveBeenCalledWith(expect.any(Object), '/app')
  })

  it('buildStart runs generate with current root', () => {
    const plugin = directivesPlugin()
      ; (plugin.buildStart as any)()
    expect(mockGenerate).toHaveBeenCalledWith(expect.any(Object), '/default-root')
  })

  it('configureServer registers add and unlink watcher handlers', () => {
    const plugin = directivesPlugin()
    const server = makeServer()
      ; (plugin.configureServer as any)(server)
    expect(server.watcher.on).toHaveBeenCalledWith('add', expect.any(Function))
    expect(server.watcher.on).toHaveBeenCalledWith('unlink', expect.any(Function))
  })

  it('add handler regenerates and invalidates for valid directives', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
    server.moduleGraph.getModuleById
      .mockReturnValueOnce({ id: 'index.js' })
      .mockReturnValueOnce(undefined)

      ; (plugin.configureServer as any)(server)
    getAddHandler(server)('/app/src/foo.directive.ts')

    expect(mockGenerate).toHaveBeenCalledTimes(1)
    expect(server.moduleGraph.invalidateModule).toHaveBeenCalledTimes(1)
  })

  it('unlink handler behaves the same as add', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.configureServer as any)(server)
    getUnlinkHandler(server)('/app/src/foo.directive.ts')

    expect(mockGenerate).toHaveBeenCalledTimes(1)
  })

  it('handler skips non-directive files', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.configureServer as any)(server)
    getAddHandler(server)('/app/src/foo.ts')

    expect(mockGenerate).not.toHaveBeenCalled()
  })

  it('handler skips files inside node_modules', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.configureServer as any)(server)
    getAddHandler(server)('/app/node_modules/pkg/foo.directive.ts')

    expect(mockGenerate).not.toHaveBeenCalled()
  })

  it('handler skips files inside excluded directories', () => {
    const plugin = directivesPlugin({ exclude: ['fixtures'] })
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.configureServer as any)(server)
    getAddHandler(server)('/app/src/fixtures/foo.directive.ts')

    expect(mockGenerate).not.toHaveBeenCalled()
  })

  it('handler skips files outside every include dir', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.configureServer as any)(server)
    getAddHandler(server)('/app/other/foo.directive.ts')

    expect(mockGenerate).not.toHaveBeenCalled()
  })

  it('handler matches when a later include dir is the match', () => {
    const plugin = directivesPlugin({ include: ['app', 'src'] })
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.configureServer as any)(server)
    getAddHandler(server)('/app/src/foo.directive.ts')

    expect(mockGenerate).toHaveBeenCalledTimes(1)
  })

  it('handleHotUpdate runs and invalidates for valid directives', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.handleHotUpdate as any)({ file: '/app/src/foo.directive.ts', server })

    expect(mockGenerate).toHaveBeenCalledTimes(1)
  })

  it('handleHotUpdate skips invalid files', () => {
    const plugin = directivesPlugin()
      ; (plugin.configResolved as any)({ root: '/app' })
    mockGenerate.mockClear()

    const server = makeServer()
      ; (plugin.handleHotUpdate as any)({ file: '/app/other/foo.directive.ts', server })

    expect(mockGenerate).not.toHaveBeenCalled()
  })
})
