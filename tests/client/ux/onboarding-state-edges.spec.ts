// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import {
  ONBOARDING_DESK_SEEN_KEY,
  ONBOARDING_GRADUATED_KEY,
  deriveUserOnboardingGraduated,
  markLiveDeskSeen,
  subscribeOnboardingState,
} from '../../../packages/company-pack/src/client/ux/onboarding-state.ts'

describe('onboarding state edge storage and event handling', () => {
  it('returns safe defaults for missing snapshots/storage and listener filtering', () => {
    expect(deriveUserOnboardingGraduated(undefined, new Set(), null)).toBe(false)
    expect(deriveUserOnboardingGraduated({ byId: { empty: undefined } }, new Set(), null)).toBe(false)
    expect(() => { markLiveDeskSeen(null) }).not.toThrow()

    const listener = vi.fn()
    const unsubscribe = subscribeOnboardingState(listener)
    window.dispatchEvent(new StorageEvent('storage', { key: ONBOARDING_GRADUATED_KEY }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'unrelated' }))
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(listener).toHaveBeenCalledTimes(2)
    unsubscribe()
    window.dispatchEvent(new StorageEvent('storage', { key: ONBOARDING_GRADUATED_KEY }))
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('swallows failing storage reads/writes and an unavailable localStorage getter', () => {
    const broken = {
      getItem: () => { throw new Error('read blocked') },
      setItem: () => { throw new Error('write blocked') },
    }
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect(deriveUserOnboardingGraduated(undefined, new Set(), broken)).toBe(false)
      expect(() => { markLiveDeskSeen(broken) }).not.toThrow()
      const seen = { getItem: (key: string) => key === ONBOARDING_DESK_SEEN_KEY ? '1' : null, setItem: vi.fn() }
      expect(() => { markLiveDeskSeen(seen) }).not.toThrow()
      expect(seen.setItem).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }

    const descriptor = Object.getOwnPropertyDescriptor(window, 'localStorage')
    if (descriptor?.configurable === true) {
      try {
        Object.defineProperty(window, 'localStorage', {
          configurable: true,
          get: () => { throw new Error('storage unavailable') },
        })
        expect(deriveUserOnboardingGraduated(undefined)).toBe(false)
      } finally {
        Object.defineProperty(window, 'localStorage', descriptor)
      }
    }
  })
})
