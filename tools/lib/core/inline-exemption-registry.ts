/**
 * Gate-local inline exemption registry.
 *
 * 这些例外原先散落在 gate 模块的 `new Set([...])` 里，没有到期日/审批人，短视修改者可直接
 * 加一项静音。现在它们只有一个可审计的登记表：值仍由各 gate 消费，但每个条目带
 * reason/expiresAt/approver，并由 tests/repo/budget/debt-ceiling.spec.ts 校验只降不升。
 *
 * 边界：这是登记表，不是豁免执行器；gate 的匹配逻辑仍在各自模块。新增例外必须同时改这里
 * 并让 ceiling 升高——测试会红，迫使审查。不要把它复制成第二份列表。
 */
export interface InlineExemptionRecord {
  /** 被 gate 匹配的原始值（路径、路径前缀或 `script\0token` 键）。 */
  readonly value: string
  /** 为什么现在还不能消除。 */
  readonly reason: string
  /** YYYY-MM-DD；到期后 validateExemptionRecord 会要求消除或续期。 */
  readonly expiresAt: string
  /** 审批人/责任角色。 */
  readonly approver: string
}

export interface InlineExemptionGroup {
  /** 只降不升的条目上限；等于当前值，任何新增都必须显式审查并改这个数字。 */
  readonly ceiling: number
  readonly entries: readonly InlineExemptionRecord[]
}

const APPROVER = 'maintainer'
const EXPIRES_AT = '2027-06-30'

export const INLINE_EXEMPTION_REGISTRY = {
  retiredPathAutoAllow: {
    ceiling: 7,
    entries: [
      {
        value: 'checks/gates/preset-required-config.ts\0scripts/verify.mjs',
        reason: '历史脚本路径引文，不是活指针；改该 gate 时复核',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'checks/gates/nav-count-claims.ts\0docs/design/architecture.md',
        reason: '历史设计文档路径引文，不是活指针；改该 gate 时复核',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'checks/gates/spec-duplicates.ts\0tests/company/dag.spec.ts',
        reason: '历史测试路径引文，不是活指针；改该 gate 时复核',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'checks/gates/bare-path.ts\0docs/design',
        reason: '历史设计文档目录引文，不是活指针；改该 gate 时复核',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'checks/gates/bare-path.ts\0notes/research',
        reason: '历史研究目录引文，不是活指针；改该 gate 时复核',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'checks/gates/bare-path.ts\0notes/postmortem',
        reason: '历史复盘目录引文，不是活指针；改该 gate 时复核',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'checks/gates/doc-taxonomy.ts\0docs/design',
        reason: '历史设计文档目录引文，不是活指针；改该 gate 时复核',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
    ],
  },
  toolTimeoutExemptFiles: {
    ceiling: 1,
    entries: [
      {
        value: 'packages/company-pack/src/host/commands/signoff-tool.ts',
        reason: '签核工具含长时审批交互；工具超时预算另有审批超时配置，不按普通工具扫描',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
    ],
  },
  testsLiteralsAllow: {
    ceiling: 4,
    entries: [
      {
        value: 'tests/client/ui/brand.spec.ts',
        reason: '品牌测试使用产品词标，不是公司事实期望值',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'tests/presets/presets.spec.ts',
        reason: 'preset 产品词标测试，不是公司事实期望值',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'tests/session/entry-probe.spec.ts',
        reason: '负向守卫必须写公司标题样本，证明编码基线拒绝混入',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'tests/repo/release/install-manual.spec.ts',
        reason: '安装手册标题是产品名 dsh-company-pack，不是部署公司名',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
    ],
  },
  archiveReadmeExempt: {
    ceiling: 3,
    entries: [
      {
        value: '_backlog/_archive/suspended_bugs/README.md',
        reason: '归档池固定索引，不是活跃清单；允许提已归档名称',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: '_backlog/_archive/suspended_issues/README.md',
        reason: '归档池固定索引，不是活跃清单；允许提已归档名称',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: '_backlog/_archive/legacy/README.md',
        reason: '旧退役文本索引，不是活跃清单；允许提已归档名称',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
    ],
  },
  flakeAllowedSkipFiles: {
    ceiling: 1,
    entries: [
      {
        value: 'tests/lib/accounting/ledger.spec.ts',
        reason: 'live bundle 台账测试需要真实 dev bundle；keyless 下按 describe.skipIf 跳过',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
    ],
  },
  trackedPortabilityAllowPrefixes: {
    ceiling: 3,
    entries: [
      {
        value: 'notes/archived/',
        reason: '归档历史引文不参与当前 portability 扫描',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: '_backlog/_archive/',
        reason: '归档历史引文不参与当前 portability 扫描',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
      {
        value: 'checks/lib/ci-security-gates/fixtures/',
        reason: '合成安全 fixture 的占位路径，不是真实主机路径',
        expiresAt: EXPIRES_AT,
        approver: APPROVER,
      },
    ],
  },
} satisfies Readonly<Record<string, InlineExemptionGroup>>

export type InlineExemptionGroupKey = keyof typeof INLINE_EXEMPTION_REGISTRY

/** 读取一个登记组的值数组；调用方只消费值，元数据仍由登记表独占。 */
export function inlineExemptionValues(group: InlineExemptionGroupKey): readonly string[] {
  return INLINE_EXEMPTION_REGISTRY[group].entries.map(entry => entry.value)
}
