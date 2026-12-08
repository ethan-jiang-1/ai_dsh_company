import type { PlaywrightBrowser, PlaywrightChromium } from '../lib/probe/playwright-types.d.ts'

export function loadChromium(root: string): Promise<PlaywrightChromium>
export function launchChromium(chromiumApi: PlaywrightChromium): Promise<PlaywrightBrowser>
