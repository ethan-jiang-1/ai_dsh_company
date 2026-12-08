// 纯逻辑：解析 `cdp-probe --steps <file>` 的步骤文件（keyless，可被 spec 直接 import）。
//
// 为什么（R4-07）：真页面车道此前只会“开页签 + 扫文本”，用户说“点这个按钮白了”时无法复现
// 一串交互。这里只做**受控的最小动作集**：按可见文本点击、等待/断言文本、向选择器输入文本。
// 不开放任意 JS（evaluate 仍由 cdp-probe 自己拼），避免把探针变成脚本执行器。

import { SLASH_COMMAND_CHECKLIST_STEPS } from '../../tools/lib/probe/probe-kit.ts'

export { SLASH_COMMAND_CHECKLIST_STEPS }

export type ProbeStepAction = 'clickText' | 'clickSelector' | 'waitText' | 'expectText' | 'typeText' | 'pressKey'

export type ProbeStep =
  | { readonly action: 'typeText'; readonly value: readonly [string, string]; readonly timeoutMs?: number }
  | {
    readonly action: Exclude<ProbeStepAction, 'typeText'>
    readonly value: string
    readonly timeoutMs?: number
  }

const ACTIONS = new Set<string>(['clickText', 'clickSelector', 'waitText', 'expectText', 'typeText', 'pressKey'])

/** 动作的人类可读名（错误/verdict 用）。 */
export function stepLabel(step: ProbeStep): string {
  return step.action === 'typeText' ? `typeText ${step.value[0]}` : `${step.action} ${step.value}`
}

/**
 * 解析步骤文件。
 * @throws {Error} 形状/动作非法时抛出可读错误（调用方按环境错误 exit 2）。
 */
export function parseProbeSteps(text: string): ProbeStep[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error: unknown) {
    throw new Error(`steps: JSON 解析失败（${error instanceof Error ? error.message : String(error)}）`)
  }
  if (!Array.isArray(raw)) throw new Error('steps: 顶层必须是数组')
  if (raw.length === 0) throw new Error('steps: 至少一步')
  return raw.map((step: unknown, index: number): ProbeStep => {
    const at = `steps[${String(index)}]`
    if (step === null || typeof step !== 'object' || Array.isArray(step)) throw new Error(`${at}: 必须是对象`)
    const record = step as Record<string, unknown>
    const keys = Object.keys(record).filter(key => key !== 'timeoutMs')
    if (keys.length !== 1) throw new Error(`${at}: 必须恰好一个动作键（可另带 timeoutMs）`)
    const action = keys[0]
    if (action === undefined || !ACTIONS.has(action)) throw new Error(`${at}: 未知动作「${String(action)}」；可用 ${[...ACTIONS].join(' / ')}`)
    const value = record[action]
    const timeoutRaw = record.timeoutMs
    if (timeoutRaw !== undefined && (typeof timeoutRaw !== 'number' || !Number.isInteger(timeoutRaw) || timeoutRaw <= 0)) {
      throw new Error(`${at}: timeoutMs 必须是正整数`)
    }
    const timeoutPatch = timeoutRaw === undefined ? {} : { timeoutMs: timeoutRaw }
    if (action === 'typeText') {
      if (!Array.isArray(value) || value.length !== 2) {
        throw new Error(`${at}: typeText 必须是 [选择器, 文本]`)
      }
      const [selector, textValue] = value as readonly unknown[]
      if (typeof selector !== 'string' || typeof textValue !== 'string') {
        throw new Error(`${at}: typeText 必须是 [选择器, 文本]`)
      }
      if (selector.trim() === '' || textValue === '') throw new Error(`${at}: typeText 选择器/文本不能为空`)
      const pair: readonly [string, string] = [selector, textValue]
      return { action: 'typeText', value: pair, ...timeoutPatch }
    }
    if (action === 'clickSelector') {
      // 图标按钮没有可读文本（aria-label 才是它的名字），clickText 命中不了——按选择器点。
      if (typeof value !== 'string' || value.trim() === '') throw new Error(`${at}: clickSelector 需要非空选择器`)
    } else if (action === 'pressKey') {
      // 键盘动作是「发消息/跑命令」唯一的真实入口：只点按钮复现不了 Enter 提交（2026-11-20 实测）。
      if (typeof value !== 'string' || !/^(Enter|Tab|Escape|ArrowUp|ArrowDown)$/.test(value)) {
        throw new Error(`${at}: pressKey 只接受 Enter/Tab/Escape/ArrowUp/ArrowDown`)
      }
    } else if (typeof value !== 'string' || value.trim() === '') {
      throw new Error(`${at}: ${action} 需要非空字符串`)
    }
    return {
      action: action as Exclude<ProbeStepAction, 'typeText'>,
      value,
      ...timeoutPatch,
    }
  })
}
