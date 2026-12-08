// Minimal structural Playwright declarations for dynamically loaded chromium drivers (`vendor/dsh/.pnpm`).

export interface PlaywrightViewportSize {
  readonly width: number
  readonly height: number
}

export interface PlaywrightWaitOptions {
  readonly state?: 'attached' | 'detached' | 'visible' | 'hidden'
  readonly timeout?: number
}

export interface PlaywrightClickOptions {
  readonly timeout?: number
  readonly force?: boolean
}

export interface PlaywrightRoleOptions {
  readonly name?: string | RegExp
  readonly exact?: boolean
}

export interface PlaywrightTextOptions {
  readonly exact?: boolean
}

export interface PlaywrightFilterOptions {
  readonly hasText?: string | RegExp
  readonly hasNotText?: string | RegExp
}

export interface PlaywrightLocator {
  first(): PlaywrightLocator
  last(): PlaywrightLocator
  nth(index: number): PlaywrightLocator
  locator(selector: string): PlaywrightLocator
  getByRole(role: string, options?: PlaywrightRoleOptions): PlaywrightLocator
  getByText(text: string | RegExp, options?: PlaywrightTextOptions): PlaywrightLocator
  getByPlaceholder(text: string | RegExp, options?: PlaywrightTextOptions): PlaywrightLocator
  filter(options: PlaywrightFilterOptions): PlaywrightLocator
  count(): Promise<number>
  click(options?: PlaywrightClickOptions): Promise<void>
  fill(value: string, options?: { readonly timeout?: number }): Promise<void>
  focus(): Promise<void>
  press(key: string, options?: { readonly delay?: number; readonly timeout?: number }): Promise<void>
  waitFor(options?: PlaywrightWaitOptions): Promise<void>
  isVisible(): Promise<boolean>
  getAttribute(name: string): Promise<string | null>
  innerText(): Promise<string>
  textContent(): Promise<string | null>
  ariaSnapshot(): Promise<string>
  evaluate<R>(pageFunction: (el: Element) => R | Promise<R>): Promise<R>
  evaluate<R, A>(pageFunction: (el: Element, arg: A) => R | Promise<R>, arg: A): Promise<R>
}

export interface PlaywrightKeyboard {
  type(text: string, options?: { readonly delay?: number }): Promise<void>
  press(key: string, options?: { readonly delay?: number }): Promise<void>
}

export interface PlaywrightMouse {
  move(x: number, y: number): Promise<void>
  click(x: number, y: number): Promise<void>
}

export interface PlaywrightFrame {
  url(): string
}

export interface PlaywrightConsoleLocation {
  readonly url: string
  readonly lineNumber?: number
  readonly columnNumber?: number
}

export interface PlaywrightConsoleMessage {
  type(): string
  text(): string
  location(): PlaywrightConsoleLocation
}

export interface PlaywrightResponse {
  status(): number
  url(): string
}

export interface PlaywrightRequest {
  method(): string
  url(): string
}

export interface PlaywrightWebSocketEndpoint {
  send(message: string | Buffer): void
  onMessage(cb: (message: string | Buffer) => void): void
  close(options?: { readonly code?: number; readonly reason?: string }): Promise<void>
}

export interface PlaywrightWebSocketRoute extends PlaywrightWebSocketEndpoint {
  connectToServer(): PlaywrightWebSocketEndpoint
}

export interface PlaywrightGotoOptions {
  readonly waitUntil?: 'load' | 'domcontentloaded' | 'networkidle' | 'commit'
  readonly timeout?: number
}

export interface PlaywrightPage {
  goto(url: string, options?: PlaywrightGotoOptions): Promise<PlaywrightResponse | null>
  reload(options?: PlaywrightGotoOptions): Promise<PlaywrightResponse | null>
  title(): Promise<string>
  mainFrame(): PlaywrightFrame
  locator(selector: string): PlaywrightLocator
  getByRole(role: string, options?: PlaywrightRoleOptions): PlaywrightLocator
  getByText(text: string | RegExp, options?: PlaywrightTextOptions): PlaywrightLocator
  getByPlaceholder(text: string | RegExp, options?: PlaywrightTextOptions): PlaywrightLocator
  setViewportSize(viewportSize: PlaywrightViewportSize): Promise<void>
  screenshot(options?: { readonly path?: string; readonly fullPage?: boolean }): Promise<Buffer>
  addInitScript(script: string): Promise<void>
  routeWebSocket(url: string | RegExp, handler: (ws: PlaywrightWebSocketRoute) => void | Promise<void>): Promise<void>
  evaluate<R>(pageFunction: (() => R | Promise<R>) | string): Promise<R>
  evaluate<R, A>(pageFunction: (arg: A) => R | Promise<R>, arg: A): Promise<R>
  readonly keyboard: PlaywrightKeyboard
  readonly mouse: PlaywrightMouse
  on(event: 'pageerror', listener: (err: Error) => void): void
  on(event: 'console', listener: (msg: PlaywrightConsoleMessage) => void): void
  on(event: 'response', listener: (res: PlaywrightResponse) => void): void
  on(event: 'request', listener: (req: PlaywrightRequest) => void): void
  on(event: 'framenavigated', listener: (frame: PlaywrightFrame) => void): void
  off(event: 'pageerror', listener: (err: Error) => void): void
  off(event: 'console', listener: (msg: PlaywrightConsoleMessage) => void): void
  off(event: 'response', listener: (res: PlaywrightResponse) => void): void
  off(event: 'request', listener: (req: PlaywrightRequest) => void): void
  off(event: 'framenavigated', listener: (frame: PlaywrightFrame) => void): void
  close(): Promise<void>
}

export interface PlaywrightNewPageOptions {
  readonly viewport?: PlaywrightViewportSize
}

export interface PlaywrightBrowser {
  newPage(options?: PlaywrightNewPageOptions): Promise<PlaywrightPage>
  close(): Promise<void>
}

export interface PlaywrightChromium {
  executablePath(): string
  launch(options?: { readonly executablePath?: string; readonly headless?: boolean }): Promise<PlaywrightBrowser>
}
