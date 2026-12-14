// @vitest-environment jsdom

// directives/src/index.test.ts

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

beforeEach(() => {
  vi.resetModules()
  document.body.innerHTML = ''
  vi.spyOn(console, 'warn').mockImplementation(() => { })
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  Object.defineProperty(document, 'readyState', {
    configurable: true,
    get: () => 'complete',
  })
})

type Loader = () => Promise<{ default: (...args: any[]) => void }>

function makeLoader(fn: (...args: any[]) => void): Loader {
  return () => Promise.resolve({ default: fn })
}

async function load() {
  return await import('./index.ts')
}

describe('registerDirectives', () => {
  it('merges multiple calls (new keys add, existing keys overwrite)', async () => {
    const { registerDirectives, runDirectivesOnPageLoad } = await load()
    const a = vi.fn()
    const b = vi.fn()
    registerDirectives({ a: makeLoader(a) })
    registerDirectives({ b: makeLoader(b) })

    document.body.innerHTML = `
      <div data-directive='{"name":"a"}'></div>
      <div data-directive='{"name":"b"}'></div>
    `
    await runDirectivesOnPageLoad()

    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })
})

describe('runDirectivesOnPageLoad — attribute formats', () => {
  it('runs directives from data-directive (legacy single)', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `<div data-directive='{"name":"a"}'></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('runs directives from data-directives as a JSON array', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const a = vi.fn()
    const b = vi.fn()
    document.body.innerHTML = `<div data-directives='[{"name":"a"},{"name":"b"}]'></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(a), b: makeLoader(b) })

    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })

  it('handles JSX array coercion (comma-joined, no outer brackets)', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const a = vi.fn()
    const b = vi.fn()
    // This is what JSX produces for `data-directives={[a(), b()]}`
    document.body.innerHTML = `<div data-directives='{"name":"a"},{"name":"b"}'></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(a), b: makeLoader(b) })

    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })

  it('handles a single-item JSX array (bare object, no brackets)', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    // JSX `[a()]` → `a().toString()` = the string itself
    document.body.innerHTML = `<div data-directives='{"name":"a"}'></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('merges directives from both attributes on the same element', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const a = vi.fn()
    const b = vi.fn()
    document.body.innerHTML = `
      <div data-directive='{"name":"a"}' data-directives='[{"name":"b"}]'></div>
    `

    await runDirectivesOnPageLoad({ a: makeLoader(a), b: makeLoader(b) })

    expect(a).toHaveBeenCalledTimes(1)
    expect(b).toHaveBeenCalledTimes(1)
  })
})

describe('runDirectivesOnPageLoad — execution order', () => {
  it('runs directives within an element in array order', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const order: string[] = []
    const a = vi.fn(() => order.push('a'))
    const b = vi.fn(() => order.push('b'))
    const c = vi.fn(() => order.push('c'))
    document.body.innerHTML = `
      <div data-directives='[{"name":"a"},{"name":"b"},{"name":"c"}]'></div>
    `

    await runDirectivesOnPageLoad({
      a: makeLoader(a),
      b: makeLoader(b),
      c: makeLoader(c),
    })

    expect(order).toEqual(['a', 'b', 'c'])
  })

  it('runs directives across elements in document order', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const order: string[] = []
    const a = vi.fn(() => order.push('a'))
    const b = vi.fn(() => order.push('b'))
    document.body.innerHTML = `
      <div data-directive='{"name":"a"}'></div>
      <div data-directive='{"name":"b"}'></div>
    `

    await runDirectivesOnPageLoad({ a: makeLoader(a), b: makeLoader(b) })

    expect(order).toEqual(['a', 'b'])
  })
})

describe('runDirectivesOnPageLoad — props', () => {
  it('passes props as additional args after the element', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `
      <div data-directive='{"name":"a","props":["hello",42]}'></div>
    `

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    const el = document.querySelector('div')
    expect(fn).toHaveBeenCalledWith(el, 'hello', 42)
  })

  it('defaults props to an empty array', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `<div data-directive='{"name":"a"}'></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).toHaveBeenCalledWith(document.querySelector('div'))
  })
})

describe('runDirectivesOnPageLoad — errors and edge cases', () => {
  it('warns on invalid JSON and skips', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `<div data-directive='not-json'></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).not.toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid'),
      expect.anything(),
    )
  })

  it('warns when a directive is not in the registry and skips it', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `<div data-directive='{"name":"missing"}'></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).not.toHaveBeenCalled()
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('Directive "missing" not found'),
      expect.anything(),
    )
  })

  it('continues running the rest of the array when one directive is missing', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `
      <div data-directives='[{"name":"missing"},{"name":"a"}]'></div>
    `

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('skips a directive whose default export is not a function', async () => {
    const { runDirectivesOnPageLoad } = await load()
    document.body.innerHTML = `<div data-directive='{"name":"bad"}'></div>`

    await expect(
      runDirectivesOnPageLoad({
        bad: () => Promise.resolve({ default: 'not-a-function' as any }),
      }),
    ).resolves.toBeUndefined()
  })

  it('filters malformed items out of the array', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `
      <div data-directives='[{"name":"a"},null,123,{}]'></div>
    `

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('skips elements with an empty attribute value', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `<div data-directives=""></div>`

    await runDirectivesOnPageLoad({ a: makeLoader(fn) })

    expect(fn).not.toHaveBeenCalled()
  })
})

describe('runDirectivesOnPageLoad — readyState', () => {
  it('defers execution until DOMContentLoaded when readyState is "loading"', async () => {
    const { runDirectivesOnPageLoad } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `<div data-directive='{"name":"a"}'></div>`

    Object.defineProperty(document, 'readyState', {
      configurable: true,
      get: () => 'loading',
    })

    const promise = runDirectivesOnPageLoad({ a: makeLoader(fn) })
    expect(fn).not.toHaveBeenCalled()

    document.dispatchEvent(new Event('DOMContentLoaded'))
    await promise

    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('runDirectivesOnDemand', () => {
  it('scopes to the given root only', async () => {
    const { runDirectivesOnDemand } = await load()
    const fn = vi.fn()
    document.body.innerHTML = `
      <div id="root"><span data-directive='{"name":"a"}'></span></div>
      <span id="other" data-directive='{"name":"a"}'></span>
    `
    const root = document.getElementById('root')!

    await runDirectivesOnDemand(root, { a: makeLoader(fn) })

    expect(fn).toHaveBeenCalledTimes(1)
    expect(fn).toHaveBeenCalledWith(document.querySelector('#root span'))
  })

  it('uses registered directives when no registry arg is passed', async () => {
    const { registerDirectives, runDirectivesOnDemand } = await load()
    const fn = vi.fn()
    registerDirectives({ a: makeLoader(fn) })
    document.body.innerHTML = `<div data-directive='{"name":"a"}'></div>`

    await runDirectivesOnDemand()

    expect(fn).toHaveBeenCalledTimes(1)
  })
})
