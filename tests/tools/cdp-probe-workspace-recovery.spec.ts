/**
 * BUG-1181：全新浏览器上下文没有已选工作区时，`cdp-probe` 必须像用户一样选工作区再开新会话——
 * 否则从 HQ「返回对话」后聊天 hero 停在「选择工作区」，`composerReady=false`，窗口 `--restart`
 * 自检与 `ui-scene --isolated` 会偶发 FAIL。
 *
 * 判据形状（源码断言，与 cdp-probe 既有守卫同款）：恢复函数存在、在 composerReady=false 时被调用，
 * 且同时认 zh/en 的工作区 chip 与「新会话」按钮。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'probes/browser-visual/cdp-probe.ts'), 'utf8')

describe('cdp-probe 工作区未选恢复（BUG-1181）', () => {
  // 负例留证 2026-12-25：BUG-1181 —— 没有 pickWorkspaceWhenUnselected 时，全新上下文跑 cdp-probe
  // 会停在「选择工作区」→ composerReady=false → window --restart 自检 exit 1（本轮两次）。
  it('BUG-1181：composerReady=false 且停在「选择工作区」时，探针先选工作区再开新会话', () => {
    expect(SOURCE).toContain('pickWorkspaceWhenUnselected')
    expect(SOURCE).toContain('if (!composerReady && attachPort === undefined) {')
    expect(SOURCE).toContain('composerReady = await pickWorkspaceWhenUnselected()')
    expect(SOURCE).toContain("includes('company-workspace')")
    expect(SOURCE).toContain('button[aria-label="选择工作区"], button[aria-label="Choose workspace"]')
    expect(SOURCE).toContain('/选择工作区|Choose a? ?workspace/i')
    expect(SOURCE).toContain('/^(新会话|New Session)/')
  })
})
