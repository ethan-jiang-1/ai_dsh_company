// 探针公共件（2026-10-14 重构轮收拢）：sleep 与两种 check 收集器的单一实现。
// 此前 33 个探针各自定义 sleep（3 种写法同义）、10 处定义「results 收集」版 check 一行、
// 5 处定义「failures 收集」版 check——改一次输出格式要点几十处（probe-window.ts 头注同款教训）。
// 何时跑：被 probes/**/*-probe.ts import（keyless 直测 = tests/session/probe-kit.spec.ts）；
//   改输出格式属行为变更——快照/金样与探针头注里的判据叙述须连带核对。
// 语义合同（与原各探针逐字一致）：输出行 = `  PASS/FAIL <label>`，detail 非空时附 `（<detail>）`。

export interface ProbeCheckResult {
  label: string
  ok: boolean
}

export type ProbeCheckFn = (label: string, ok: boolean, detail?: string) => void

export interface FailingCheckFn {
  (label: string, ok: boolean, detail?: string): void
  skip: (label: string, detail?: string) => void
}

/** 等待 ms 毫秒（Promise 版 setTimeout；原 3 种同义写法收敛于此）。 */
export const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

/** 造「results 收集」版 check：push {label, ok} 后打一行 PASS/FAIL——判分探针的形状（exit 码从 results 数）。 */
export const makeCheck = (results: ProbeCheckResult[]): ProbeCheckFn => (label, ok, detail = '') => {
  results.push({ label, ok })
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : `（${detail}）`}`)
}

/** 造「failures 收集」版 check：只记失败 label（浏览器/视觉探针的轻量形状，不打扰 results）。 */
export const makeFailingCheck = (failures: string[]): FailingCheckFn => {
  const check = ((label: string, ok: boolean, detail = '') => {
    console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : `（${detail}）`}`)
    if (!ok) failures.push(label)
  }) as FailingCheckFn
  // 第三态：显式跳过。不要把 SKIP 写成 PASS（审计 2026-10-20：绿的含义被稀释）。
  check.skip = (label: string, detail = '') => {
    console.log(`  SKIP ${label}${detail === '' ? '' : `（${detail}）`}`)
  }
  return check
}

/**
 * 高频斜杠命令真入口走查单（共享地基：供 judge `ui-scene --slash-check` 与 show `probe-steps` 消费）。
 * 先点进预置活跃会话（`REQ-001`），再逐条输入命令 → `Escape` 关补全菜单 → `Enter` 提交 →
 * 等待**仅出现在命令回执正文中、绝不在输入字符串里出现**的语言无关特征串（防输入框回显真空假绿）。
 */
export const SLASH_COMMAND_CHECKLIST_STEPS = [
  { clickText: 'REQ-001' },
  { typeText: ['[data-composer-input][contenteditable="true"]', '/company-settings'] },
  { pressKey: 'Escape' },
  { pressKey: 'Enter' },
  { waitText: 'wiki=', timeoutMs: 8_000 },
  { typeText: ['[data-composer-input][contenteditable="true"]', '/delivery'] },
  { pressKey: 'Escape' },
  { pressKey: 'Enter' },
  { waitText: 'delivery-rules.json', timeoutMs: 8_000 },
  { typeText: ['[data-composer-input][contenteditable="true"]', '/prd'] },
  { pressKey: 'Escape' },
  { pressKey: 'Enter' },
  { waitText: '/prd check <deliverables', timeoutMs: 8_000 },
  { typeText: ['[data-composer-input][contenteditable="true"]', '/req'] },
  { pressKey: 'Escape' },
  { pressKey: 'Enter' },
  { waitText: '/req check <deliverables', timeoutMs: 8_000 },
  { typeText: ['[data-composer-input][contenteditable="true"]', '/company-diagnostics'] },
  { pressKey: 'Escape' },
  { pressKey: 'Enter' },
  { waitText: 'company-client-errors.log', timeoutMs: 8_000 },
]
