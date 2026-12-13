/**
 * Guards that Vitest Node CJS/ESM module resolution pins `react` and `react-dom` strictly to root `node_modules`,
 * preventing dual ReactDOM dispatcher failures after `pnpm -C vendor/dsh install`.
 */
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import {
  isReactSpecifier,
  pinSingleReactModules,
  remapVendorReactUrl,
  resolveSingleReactUrl,
} from '../../support/single-react.ts'

describe('single-react CJS/ESM module pinning', () => {
  it('resolves React and ReactDOM entrypoints strictly under root node_modules', () => {
    for (const specifier of ['react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', 'react-dom/test-utils']) {
      expect(isReactSpecifier(specifier)).toBe(true)
      const resolved = resolveSingleReactUrl(specifier, ROOT)
      expect(resolved, `${specifier} 应固定到根 node_modules`).toBeDefined()
      expect(resolved).not.toContain('/vendor/dsh/node_modules/')
    }
    expect(isReactSpecifier('react-router')).toBe(false)
    expect(resolveSingleReactUrl('react-router', ROOT)).toBeUndefined()
    expect(resolveSingleReactUrl('react/nonexistent-subpath', ROOT)).toBeUndefined()
  })

  it('remaps vendor .pnpm react-dom file URLs back to the root workspace copy', () => {
    const fakeVendorPath = join(
      ROOT,
      'vendor/dsh/node_modules/.pnpm/react-dom@18.3.1_react@18.3.1/node_modules/react-dom/cjs/react-dom.development.js',
    )
    const remappedFromUrl = remapVendorReactUrl(pathToFileURL(fakeVendorPath).href, ROOT)
    expect(remappedFromUrl).toBeDefined()
    expect(remappedFromUrl).toContain('/node_modules/.pnpm/react-dom@')
    expect(remappedFromUrl).not.toContain('/vendor/dsh/node_modules/')

    const remappedFromPath = remapVendorReactUrl(fakeVendorPath, ROOT)
    expect(remappedFromPath).toBe(remappedFromUrl)
    expect(remapVendorReactUrl('file:///tmp/other/lodash/index.js', ROOT)).toBeUndefined()
    expect(pinSingleReactModules(ROOT)).toBe(false)
  })

  it('shares the exact root react and react-dom instances when loaded from vendor @testing-library/react', () => {
    const vendorPnpm = join(ROOT, 'vendor/dsh/node_modules/.pnpm')
    if (!existsSync(vendorPnpm)) return
    const rtlEntry = readdirSync(vendorPnpm).find(name => name.startsWith('@testing-library+react@'))
    if (rtlEntry === undefined) return
    const rtlPure = join(vendorPnpm, rtlEntry, 'node_modules/@testing-library/react/dist/pure.js')
    if (!existsSync(rtlPure)) return

    const rootReq = createRequire(join(ROOT, 'package.json'))
    const vendorReq = createRequire(rtlPure)
    const rootReact: unknown = rootReq('react')
    const vendorReact: unknown = vendorReq('react')
    const rootReactDom: unknown = rootReq('react-dom')
    const vendorReactDom: unknown = vendorReq('react-dom')
    const rootReactDomClient: unknown = rootReq('react-dom/client')
    const vendorReactDomClient: unknown = vendorReq('react-dom/client')
    const loadedRtl: unknown = vendorReq(rtlPure)
    expect(vendorReact).toBe(rootReact)
    expect(vendorReactDom).toBe(rootReactDom)
    expect(vendorReactDomClient).toBe(rootReactDomClient)
    expect(
      typeof loadedRtl === 'object' && loadedRtl !== null && 'render' in loadedRtl
        ? typeof loadedRtl.render
        : undefined,
    ).toBe('function')

    const vendorReactLoaded = Object.keys(rootReq.cache).filter(key => /\/vendor\/dsh\/node_modules\/\.pnpm\/react(?:-dom)?@/.test(key))
    expect(vendorReactLoaded).toEqual([])
  })
})
