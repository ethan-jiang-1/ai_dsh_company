/**
 * ui-scene `scene.json` 回执的卫生与身份 helper（keyless；纯函数，可被 spec 直引）。
 *
 * 背景（第三轮 E2E 工具复核）：回执此前原样写带 `?token=` 的 URL，且没有 argv / git sha /
 * seed / steps 指纹——回执既可能泄凭据，也回答不了「这张回执是哪棵 SHA 的哪个场景」。
 * 这里只做最小修补：脱敏 URL 与 argv，给出可复现的运行身份；不引入新 runner / 新格式层。
 */

import { createHash } from 'node:crypto'

/** 运行身份：posted 在 scene.json 里，用于把回执对到某棵 SHA / 某个 seed / 某份 steps。 */
export interface UiSceneReceiptIdentity {
  readonly argv: readonly string[]
  readonly gitSha: string | null
  readonly seed: 'empty' | 'seeded'
  readonly lang: string
  readonly stepsSha256: string | null
  readonly stepsCount: number | null
}

/**
 * 回执里的 URL 脱敏：只把 `token` 参数值替换成 `<redacted>`（其余 query 原样保留）。
 * 非法 URL 退回正则脱敏——绝不抛（回执写入路径不能因解析失败而丢回执）。
 * @param raw - 待脱敏的 URL。
 * @returns 可落盘的 URL（token 值不可还原）。
 */
export function redactReceiptUrl(raw: string): string {
  try {
    const parsed = new URL(raw)
    if (parsed.searchParams.has('token')) parsed.searchParams.set('token', '<redacted>')
    return parsed.toString()
  } catch {
    return raw.replace(/([?&]token=)[^&\s]+/g, '$1<redacted>')
  }
}

/**
 * argv 单项脱敏：模式同上；没有 token 的普通参数原样返回。
 * @param arg - 单个命令行参数。
 * @returns 脱敏后的参数。
 */
export function redactReceiptArgvValue(arg: string): string {
  return arg.replace(/([?&]token=)[^&\s]+/g, '$1<redacted>')
}

/**
 * 给 steps 文件算稳定指纹（空 / 非法 JSON 不抛）。
 * @param stepsText - steps 文件原文；缺席 = null。
 * @returns sha256 十六进制与该步数（数组元素数）或 null。
 */
export function stepsFingerprint(stepsText: string | null | undefined): {
  readonly stepsSha256: string | null
  readonly stepsCount: number | null
} {
  if (typeof stepsText !== 'string') return { stepsSha256: null, stepsCount: null }
  const stepsSha256 = createHash('sha256').update(stepsText).digest('hex')
  let stepsCount: number | null = null
  try {
    const parsed: unknown = JSON.parse(stepsText)
    if (Array.isArray(parsed)) stepsCount = parsed.length
  } catch {
    // intentional-fallback: 指纹仍可用；非法 JSON 由 cdp-probe 的 steps 解析报环境错。
  }
  return { stepsSha256, stepsCount }
}

/**
 * 构造写进 scene.json 的运行身份块。
 * @param input - argv（未脱敏，本函数内脱敏）、git sha、seed 名、lang、steps 原文。
 * @returns 可直接 spread 进 receipt 的身份字段。
 */
export function buildUiSceneReceiptIdentity(input: {
  readonly argv: readonly string[]
  readonly gitSha: string | null
  readonly seed: 'empty' | 'seeded'
  readonly lang: string
  readonly stepsText?: string | null | undefined
}): UiSceneReceiptIdentity {
  const { stepsSha256, stepsCount } = stepsFingerprint(input.stepsText ?? null)
  return {
    argv: input.argv.map(redactReceiptArgvValue),
    gitSha: input.gitSha,
    seed: input.seed,
    lang: input.lang,
    stepsSha256,
    stepsCount,
  }
}
