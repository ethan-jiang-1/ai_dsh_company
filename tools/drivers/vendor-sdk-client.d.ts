// Structural ambient types for runtime built artifacts inside `vendor/dsh/*/lib/index.js`
// (loaded dynamically via createRequire so scripts typecheck cleanly without editing read-only `vendor/dsh/`).

export interface VendorUserQuestionRequest {
  readonly requestId: string
  readonly sessionId: string
  readonly questions: readonly { readonly id: string }[]
}

export type VendorUserQuestionResult =
  | { readonly answers: { readonly id: string; readonly selected: string[]; readonly custom?: string }[] }
  | { readonly cancelled: true }

export interface VendorDeepSeekHarnessOptions {
  readonly dshBin?: string
  readonly profile?: string
  readonly patches?: string[]
  readonly dshHome?: string
  readonly cwd?: string
  readonly processCwd?: string
  readonly provider?: string
  readonly model?: string
  readonly reasoningEffort?: string
  readonly approvalRequests?: boolean
  readonly onUserQuestion?: (
    request: VendorUserQuestionRequest,
    context: { readonly signal: AbortSignal },
  ) => Promise<VendorUserQuestionResult>
  readonly initializeTimeoutMs?: number
  readonly requestTimeoutMs?: number
  readonly env?: NodeJS.ProcessEnv
}

export interface VendorHarnessNotification {
  readonly method: string
  readonly params: Record<string, unknown>
}

export interface VendorNotificationSubscription {
  next(): Promise<VendorHarnessNotification>
  close(): void
}

export interface VendorHarnessClientInstance {
  start(): void
  onRequest(handler: (method: string, params: unknown) => Promise<unknown>): void
  prompt(sessionId: string, contentBlocks: readonly { readonly type: 'text'; readonly text: string }[]): Promise<string>
  request(method: string, params?: object, timeoutMs?: number): Promise<unknown>
  subscribeSessionTree(sessionId: string): VendorNotificationSubscription
}

export interface VendorDeepSeekHarnessInstance {
  readonly client: VendorHarnessClientInstance
  session(sessionId?: string): { readonly id: string }
  start(): Promise<void>
  run(prompt: string): Promise<unknown>
  close(): Promise<void>
}

export interface VendorSdkClientModule {
  readonly DeepSeekHarness: new (options?: VendorDeepSeekHarnessOptions) => VendorDeepSeekHarnessInstance
}

export interface VendorSessionPersistenceHandle {
  append(events: readonly Record<string, unknown>[]): Promise<void>
  close(): Promise<void>
}

export interface VendorCordisContext {
  plugin(mod: unknown, config: { readonly root: string }): Promise<void>
  readonly sessionPersistence: {
    create(header: Record<string, unknown>): Promise<VendorSessionPersistenceHandle>
  }
  readonly fiber: {
    dispose(): Promise<void>
  }
}

export interface VendorCordisModule {
  readonly Context: new () => VendorCordisContext
}
