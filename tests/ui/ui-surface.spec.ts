/**
 * 产品 UI 收口（2026-11-02 起；2026-11-29 扩；2026-12-06 V6.5 Slice 1 Layer 0 净化）：
 * company profile 声明式关闭 21 项工程/冲突上游 UI 行与无消费口命令，并把 Web `ui-chat` 缺省切为 compact。
 *
 * 判据：
 * - 每条禁用的 id 必须真实存在于 web-app 或 base bundle（上游改名/删行时本 spec 先红，别让 patch 静默 not-found）；
 * - 用替换语义（顶层 `- id:`）+ `disabled: true` 整行关，不改 vendor；
 * - 四项核心能力（`ui-workspace` / `ui-plan` / `ui-message-feedback` / `ui-shortcuts`）与宿主服务
 *   （`terminal-controller` / `schedule` / `agent-preset-registry` / `skill` / `message-feedback`）不跟着关；
 * - Preset 工具瘦身：全 11 预设不含 `command-compact`（自动 `compaction-basic` 与 `tool-result-pruner` 保留），
 *   6 高管不含 `tool-jobs`，CEO 不含 `command-goal` / `tool-goal` / `tool-cordis`。
 *
 * 不证明什么：真 DSH Loader 组合与浏览态加载由 `tests/client/company-client-lifecycle-and-surface.spec.ts`
 * 与 `checks/lanes/preset.entry.ts` + `client-load.entry.ts` 证明。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { COMPANY_ROLE_IDS, COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.ts'

const PACK_PATCH = readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8')
const WEB_APP_PATCH = readFileSync(join(ROOT, 'vendor/dsh/packages/bundle/web-app/cordis.patch.yml'), 'utf8')
const BASE_PATCH = readFileSync(join(ROOT, 'vendor/dsh/packages/bundle/base/cordis.patch.yml'), 'utf8')

/** 取一个顶层替换行（`- id: <id>` 到下一个顶层 `- ` 行）；找不到返回空串。 */
function topLevelRow(text: string, id: string): string {
  const lines = text.split('\n')
  const start = lines.findIndex(line => line === `- id: ${id}`)
  if (start === -1) return ''
  const out = [lines[start] as string]
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i] as string
    if (line.startsWith('- ')) break
    out.push(line)
  }
  return out.join('\n')
}

const DISABLED_WEB_APP_ROWS: ReadonlyArray<readonly [string, string]> = [
  // 既有 5 项
  ['ui-trajectory', '@deepseek-ai/dsh-client-ui-trajectory'],
  ['ui-sidebar-terminal', '@deepseek-ai/dsh-client-ui-sidebar-terminal'],
  ['ui-plugin-manager', '@deepseek-ai/dsh-client-ui-plugin-manager'],
  ['ui-schedule', '@deepseek-ai/dsh-client-ui-schedule'],
  ['entry-customization', '@deepseek-ai/dsh-client-ui-entry-customization'],
  // V6.5 Slice 1 新增 14 项（住 web-app）
  ['ui-permission', '@deepseek-ai/dsh-client-ui-permission-presets'],
  ['ui-agent-preset', '@deepseek-ai/dsh-client-ui-agent-preset'],
  ['ui-skill', '@deepseek-ai/dsh-client-ui-skill'],
  ['ui-goal', '@deepseek-ai/dsh-client-ui-goal'],
  ['ui-jobs', '@deepseek-ai/dsh-client-ui-jobs'],
  ['ui-cordis', '@deepseek-ai/dsh-client-ui-cordis'],
  ['session-log-download', '@deepseek-ai/dsh-session-log-export'],
  ['ui-settings-shell', '@deepseek-ai/dsh-client-ui-settings-shell'],
  ['ui-settings-agent-loop', '@deepseek-ai/dsh-client-ui-settings-agent-loop'],
  ['ui-settings-subagent', '@deepseek-ai/dsh-client-ui-settings-subagent'],
  ['ui-settings-web-search', '@deepseek-ai/dsh-client-ui-settings-web-search'],
  ['ui-settings-session-log', '@deepseek-ai/dsh-client-ui-settings-session-log'],
  // DSH 0.2.2 Slice 3 (D2-UI): 禁用内置团队壳（保 Host agent-team 与 agentTeam 投影）
  ['ui-agent-team', '@deepseek-ai/dsh-client-ui-agent-team'],
  // DSH 0.3.0（D3）：新增 UI 行净化
  ['ui-session-panel', '@deepseek-ai/dsh-client-ui-session-panel'],
  ['action-cards', '@deepseek-ai/dsh-action-cards'],
  ['client-ui-action-cards', '@deepseek-ai/dsh-client-ui-action-cards'],
  ['creation-recommendations', '@deepseek-ai/dsh-creation-recommendations'],
  ['client-ui-creation-recommendations', '@deepseek-ai/dsh-client-ui-creation-recommendations'],
  ['plugin-recommendations', '@deepseek-ai/dsh-plugin-recommendations'],
  ['client-ui-plugin-recommendations', '@deepseek-ai/dsh-client-ui-plugin-recommendations'],
  ['deepseek-chat-import', '@deepseek-ai/dsh-deepseek-chat-import'],
  // 负例留证 2026-12-07：BUG-610 —— 未禁用 ui-brand-official 时正式构建下 sidebar.brand.mark/name priority:0 撞车崩溃且全环境泄漏 PixelWhale ⇒ 本条红；禁用后绿。BUG-610
  ['ui-brand-official', '@deepseek-ai/dsh-client-ui-brand-official'],
]

const DISABLED_BASE_ROWS: ReadonlyArray<readonly [string, string]> = [
  ['permission', '@deepseek-ai/dsh-permission-presets'],
  ['command-feedback', '@deepseek-ai/dsh-command-feedback'],
]

describe('company profile UI 收口：Layer 0 净化与 ui-chat 紧凑默认', () => {
  it.each(DISABLED_WEB_APP_ROWS)('web-app 确有 %s 行（禁用的是真行，不是拼错）', (id) => {
    expect(WEB_APP_PATCH, `web-app bundle 缺 ${id}；上游改名/删行后本 patch 会静默 not-found`)
      .toMatch(new RegExp(`^\\s+- id: ${id}$`, 'm'))
  })

  it.each(DISABLED_BASE_ROWS)('base 确有 %s 行（禁用的是真行，不是拼错）', (id) => {
    expect(BASE_PATCH, `base bundle 缺 ${id}；上游改名/删行后本 patch 会静默 not-found`)
      .toMatch(new RegExp(`^\\s+- id: ${id}$`, 'm'))
  })

  it.each([...DISABLED_WEB_APP_ROWS, ...DISABLED_BASE_ROWS])('%s 被顶层替换行禁用（%s）', (id, pkg) => {
    const row = topLevelRow(PACK_PATCH, id)
    expect(row, `缺顶层 ${id} 替换行`).not.toBe('')
    expect(row).toContain(`name: '${pkg}'`)
    expect(row).toMatch(/^\s+disabled: true$/m)
  })

  it('ui-chat 顶层替换行把 Web 缺省工作细节与用量切为 compact（仍保留用户设置自由）', () => {
    expect(WEB_APP_PATCH).toMatch(/^\s+- id: ui-chat$/m)
    const row = topLevelRow(PACK_PATCH, 'ui-chat')
    expect(row).toContain("name: '@deepseek-ai/dsh-client-ui-chat'")
    expect(row).toMatch(/^\s+transcriptView:\s*compact$/m)
    expect(row).toMatch(/^\s+performanceUsage:\s*compact$/m)
    expect(row).not.toMatch(/^\s+disabled:\s*true$/m)
  })

  it.each([
    'agent-preset-registry',
    'sandbox-policy',
    'approval',
    'terminal-controller',
    'schedule',
    'skill',
    'message-feedback',
    'ui-workspace',
    'ui-plan',
    'ui-message-feedback',
    'ui-shortcuts',
  ])('核心能力与宿主服务 %s 保持启用，不被误禁用', (id) => {
    const row = topLevelRow(PACK_PATCH, id)
    expect(row).not.toMatch(/^\s+disabled:\s*true$/m)
  })

  it('Preset 工具瘦身：全 11 预设无 command-compact、6 高管无 tool-jobs、CEO 无 goal/cordis 工程行', () => {
    const allPresets = [...COMPANY_ROLE_IDS, ...COMPANY_SUPPORT_PRESET_IDS]
    expect(allPresets.length).toBeGreaterThanOrEqual(11)
    for (const preset of allPresets) {
      const yml = readFileSync(join(ROOT, 'packages/company-pack/presets', preset, 'agent.cordis.yml'), 'utf8')
      expect(yml, `${preset} 不应再挂 command-compact`).not.toContain("'@deepseek-ai/dsh-command-compact'")
    }
    for (const role of COMPANY_ROLE_IDS) {
      const yml = readFileSync(join(ROOT, 'packages/company-pack/presets', role, 'agent.cordis.yml'), 'utf8')
      const usesWorkflow = yml.includes("'@deepseek-ai/dsh-tool-workflow'")
      if (usesWorkflow) {
        // tool-workflow 默认 enableRunInBackground: true，必须配 tool-jobs 控制器避免 jobs-local:210 抛错。
        expect(yml, `${role} 挂载 tool-workflow 必须保留 tool-jobs 控制器`).toContain("'@deepseek-ai/dsh-tool-jobs'")
      } else {
        expect(yml, `${role} 无 Shell 且无 workflow 不应挂 tool-jobs`).not.toContain("'@deepseek-ai/dsh-tool-jobs'")
      }
      expect(yml, `${role} 必须保留自动 compaction-basic`).toContain("'@deepseek-ai/dsh-compaction-basic'")
    }
    const ceoYml = readFileSync(join(ROOT, 'packages/company-pack/presets/ceo/agent.cordis.yml'), 'utf8')
    for (const pkg of ['@deepseek-ai/dsh-command-goal', '@deepseek-ai/dsh-tool-goal', '@deepseek-ai/dsh-tool-cordis']) {
      expect(ceoYml, `ceo 不应再挂 ${pkg}`).not.toContain(`'${pkg}'`)
    }
  })
})
