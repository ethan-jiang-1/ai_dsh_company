/**
 * 公司盘载体登记（2026-11-13，P0 对抗性边界矩阵）。
 *
 * 一个事实（`.dsh-company` 形状/安全）有 N 个载体；登记表是「谁解释了这个事实」的唯一地图。
 * `checks/gates/company-root-carriers.ts` 拿它做机械门禁：新写入口不登记 → `pnpm verify` 红。
 *
 * 三档 + 工具盘：
 * - `CARRIERS`：已收口、由矩阵覆盖的载体；`coveredBy` 必须能对上 spec 标题。
 * - `EXEMPT`：不写 workspace 公司盘的载体（home 锁/设置/日志等），带理由。
 * - `KNOWN_GAP`：已知未收口的公司盘写入口，带缺陷卡号；门禁不判红但必须在 PASS 行列出。
 * - `WORKSPACE_TOOLING`：维护工具（非 pack 运行时）直写 `.dsh-company` 的入口，带理由。
 *
 * 路径相对仓库根；`symbol` 必须在该文件里出现（门禁粗验，不做 AST）。
 */

export interface CarrierFact {
  id: string
  contract: string
  spec: string
  invariant: string
}

export interface CarrierEntry {
  id: string
  module: string
  symbol: string
  kind: string
  companyRoot: boolean
  coveredBy: string
}

export interface ExemptCarrierEntry {
  module: string
  reason: string
}

export interface KnownGapCarrierEntry {
  kind: string
  module: string
  symbol?: string
  bug: string
}

export interface WorkspaceToolingEntry {
  module: string
  symbol: string
  reason: string
}

/** 形状矩阵覆盖的事实；`contract` 指向当前合同，`spec` 指向矩阵 spec。 */
export const FACTS: CarrierFact[] = [
  {
    id: 'company-root-safety',
    contract: 'docs/contracts/data-model.md',
    spec: 'company-root-safety',
    invariant: '任意形状下，公司盘写入口只写根内，或抛 typed refusal；外部字节不变',
  },
  {
    id: 'company-file-shape',
    contract: 'docs/contracts/data-model.md',
    spec: 'file-shape-agreement',
    invariant: '同一形状下，所有读载体归一后 ok / not-ok 一致；允许的偏离必须声明',
  },
  {
    id: 'repo-markdown-single-primitive',
    contract: 'docs/testing.md',
    spec: 'repo-markdown',
    invariant: '门禁与 tools/lib 严禁手写裸 YAML frontmatter 正则或裸 Markdown ## 节切分，一律走注册原语',
  },
]

/** 治理面唯一允许直接承载 Markdown/frontmatter 底层解析的原语模块（其余门禁与 tools/lib 禁裸解析）。 */
export const MARKDOWN_PRIMITIVES: string[] = [
  'tools/lib/core/repo-markdown.ts',
  'tools/lib/core/markdown-links.ts',
]

/** 已收口载体：写入口与读载体共用一张表，`kind` 区分。 */
export const CARRIERS: CarrierEntry[] = [
  {
    id: 'company.root',
    module: 'packages/company-pack/src/host/run-bundle/company-root.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'catalog.regenerate',
    module: 'packages/company-pack/src/host/ledger/catalog.ts',
    symbol: 'regenerateCatalog',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'startup.write',
    module: 'packages/company-pack/src/host/startup/startup-store.ts',
    symbol: 'writeStartupSettings',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'charter.identity.write',
    module: 'packages/company-pack/src/host/run-bundle/charter-rpc.ts',
    symbol: 'writeCharterIdentity',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'charter.policy.write',
    module: 'packages/company-pack/src/host/run-bundle/charter-rpc.ts',
    symbol: 'writePolicyLineCas',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'bootstrap.apply',
    module: 'packages/company-pack/src/host/run-bundle/bootstrap.ts',
    symbol: 'applyBootstrap',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'export.governance',
    module: 'packages/company-pack/src/host/ledger/governance-export.ts',
    symbol: 'exportGovernance',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'bundle.write',
    module: 'packages/company-pack/src/host/run-bundle/bundle-manifest.ts',
    symbol: 'writeBundleManifest',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'log.rotating',
    module: 'packages/company-pack/src/host/logging/rotating-log.ts',
    symbol: 'appendRotatingLine',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'log.append',
    module: 'packages/company-pack/src/host/run-bundle/bundle-manifest.ts',
    symbol: 'appendUpgradeLog',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'cultivation.writeRecord',
    module: 'packages/company-pack/src/host/cultivation/cultivation-storage.ts',
    symbol: 'nodeCultivationStorage',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'cultivation.pendingRevoke',
    module: 'packages/company-pack/src/host/cultivation/revoke-journal.ts',
    symbol: 'writePendingRevoke',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'verdict.fix',
    module: 'packages/company-pack/src/host/commands/verdict-hash-tool.ts',
    symbol: 'writeVerdictFileAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'company.fileProblem',
    module: 'packages/company-pack/src/host/run-bundle/company-root.ts',
    symbol: 'companyFileProblem',
    kind: 'reader',
    companyRoot: true,
    coveredBy: 'file-shape-agreement',
  },
  {
    id: 'company.fileProblemAt',
    module: 'packages/company-pack/src/host/run-bundle/company-root.ts',
    symbol: 'companyFileProblemAt',
    kind: 'reader',
    companyRoot: true,
    coveredBy: 'file-shape-agreement',
  },
  {
    id: 'safe.plainFileProblem',
    module: 'packages/company-pack/src/host/fs/safe-file.ts',
    symbol: 'plainFileProblem',
    kind: 'reader',
    companyRoot: true,
    coveredBy: 'file-shape-agreement',
  },
  {
    id: 'safe.writeTextInside',
    module: 'packages/company-pack/src/host/fs/safe-file.ts',
    symbol: 'writeTextInside',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'company.readText',
    module: 'packages/company-pack/src/host/run-bundle/company-root.ts',
    symbol: 'readCompanyText',
    kind: 'reader',
    companyRoot: true,
    coveredBy: 'file-shape-agreement',
  },
  {
    id: 'company.readFileAt',
    module: 'packages/company-pack/src/host/run-bundle/company-root.ts',
    symbol: 'readCompanyFileAt',
    kind: 'reader',
    companyRoot: true,
    coveredBy: 'file-shape-agreement',
  },
  {
    id: 'hub.seatSync',
    module: 'packages/company-pack/src/host/company-node/hub-seat-sync.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'hub.pulseSync',
    module: 'packages/company-pack/src/host/company-node/hub-pulse-sync.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'signoff.record',
    module: 'packages/company-pack/src/host/commands/signoff-tool.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'cultivation.interfaceCard',
    module: 'packages/company-pack/src/host/cultivation/cultivation-hub-dispatch.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'companyNode.collaborationInbox',
    module: 'packages/company-pack/src/host/company-node/collaboration-inbox-store.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'companyNode.hubNoticeOutbox',
    module: 'packages/company-pack/src/host/company-node/hub-notice-outbox.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'companyNode.hubDocs',
    module: 'packages/company-pack/src/host/company-node/hub-docs.ts',
    symbol: 'writeTextInside',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'motion.init',
    module: 'packages/company-pack/src/host/commands/init-motion-tool.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
  {
    id: 'motion.close',
    module: 'packages/company-pack/src/host/commands/close-motion-tool.ts',
    symbol: 'writeCompanyAtomic',
    kind: 'writer',
    companyRoot: true,
    coveredBy: 'company-root-safety',
  },
]

/** 不写 workspace 公司盘的载体；`reason` 是豁免的唯一凭据。 */
export const EXEMPT: ExemptCarrierEntry[] = [
  {
    module: 'packages/company-pack/src/host/ledger/presented-domain.ts',
    reason: '写 <DSH_HOME>/storages 的 presented 域，不在 workspace 公司盘',
  },
  {
    module: 'packages/company-pack/src/host/run-bundle/lease.ts',
    reason: '写 <DSH_HOME>/company-pack.lock，不在 workspace 公司盘',
  },
  {
    module: 'packages/company-pack/src/host/workspace/workspace-resolution.ts',
    reason: '写 <DSH_HOME>/company/settings.json 的 saved workspace，不在 workspace 公司盘',
  },
  {
    module: 'packages/company-pack/src/host/hub/hub-store.ts',
    reason: '写 hub SQLite 同目录的 seq watermark 旁路文件，不在 workspace 公司盘',
  },
]

/** 矩阵未覆盖的已知入口；每条的 `bug` 必须是 _backlog（活跃或归档）里真实存在的卡。 */
export const KNOWN_GAP: KnownGapCarrierEntry[] = []

/**
 * 维护工具直写工作区 `.dsh-company` 的入口（不是 pack 运行时；按设计不经 company-root）。
 * policy §P2 的「禁裸 `.dsh-company` 路径拼接」对这些入口 = 必须在此登记并写理由；
 * 新增未登记入口 → `company-root-carriers` 红。`symbol` 必须在该文件里出现（门禁粗验）。
 */
export const WORKSPACE_TOOLING: WorkspaceToolingEntry[] = [
  {
    module: 'tools/lib/core/rehearsal.ts',
    symbol: 'mirrorCompanyReference',
    reason: '演练盘镜像：只写 runtime/rehearsal-workspace（gitignored）的 .dsh-company 参考状态，不触达用户 workspace',
  },
  {
    module: 'tools/lib/core/kb-seeds.ts',
    symbol: 'RUN_BUNDLE_DIR',
    reason: 'kb 种子派生：bundle:init 与排练场按 seed.json 在建盘期写 .dsh-company 初始盘；bootstrap 工具，不是运行时写入口',
  },
  {
    module: 'probes/lib/session-drive.ts',
    symbol: 'seedDirtyFixtures',
    reason: '隔离探索脏环境夹具：只写 runtime/tmp/explore-drive-*（gitignored）旁的邻居公司盘哨兵文件，跑完即删，不触达用户 workspace',
  },
]
