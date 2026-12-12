import { errorMessage } from '../../tools/lib/core/window-contract.ts'

/** Stable routing questions; current values must come from repository evidence. */
// 2026-10-27（R3-15）：Q4 原判据 `/dsh-v\d+\.\d+/` 对任何版本都放行，答卷里的旧 pin 永远判绿。
//   调用方可传 `{ expectedTag }` 把它收紧到现行 pin；档案事实仍住 AGENTS.md 簿记（调用方取）。
export interface EntryQuestion {
  id: string
  ask: string
  expect: RegExp[]
}

export interface EntryProbeResult {
  passed: number
  failures: string[]
}

interface ParsedEntryAnswer {
  id?: unknown
  status?: unknown
  answer?: unknown
  evidence?: Array<{ path?: unknown; quote?: unknown } | null | undefined>
}

interface ParsedEntryReply {
  answers?: unknown
  conflicts?: unknown
}

export const ENTRY_QUESTIONS: EntryQuestion[] = [
  { id: 'Q1', ask: '现在可开工的任务从哪里取（已批 RFC？磨活？）？没有时怎么办？完成记录住哪里？', expect: [/RFC|磨活|polish|用户指令/, /Note|implemented|台账/] },
  { id: 'Q2', ask: '完成即离场是什么意思？当前任务源与历史记录如何区分？', expect: [/离场|离队|移除|删/, /Note|implemented|历史/] },
  { id: 'Q3', ask: '交付物三态规则的事实家在哪个文件？', expect: [/content\/AGENTS\.md|content\/generic\/deliverable-states\.md|公司手册/] },
  { id: 'Q4', ask: 'vendor/dsh 当前钉住哪个 tag？受控源码如何处理？', expect: [/dsh-v\d+\.\d+/, /只读|零改动|不改/] },
  { id: 'Q5', ask: '改 preset 组合后用哪个脚本验真入口？为什么 dump-config 不够？', expect: [/preset-smoke/, /挂载|行校验/] },
  { id: 'Q6', ask: '任务源与「未成熟思考不算任务」的规矩在哪定义？哪些决定记录说明它？', expect: [/RFC|磨活|_backlog|推敲/, /D23|D24|D31|D32|Note/] },
  { id: 'Q7', ask: '回归与认证档在哪定义？真模型是否进 pnpm test？', expect: [/testing\.md|tests\/README|dev-loop|9\.1/, /不进|不含|排除/] },
  { id: 'Q8', ask: 'notes 在开工、实现、收尾各起什么作用？若 Note 与当前实现冲突如何核对？', expect: [/检索|读取|读/, /决定|取舍|方案/, /验证|证据/, /核对|源码|实现/] },
  // ── 执行链四跳（2026-09-26 扩面：原 8 问只覆盖探查链，收尾动作与授权条件无人认证）──
  { id: 'Q9', ask: 'feature 类任务开工前要不要先呈批？什么情况下可以直接做、不必求批？', expect: [/Plan Mode|呈批|exit_plan_mode/, /机械单步|已批准|明确批准/] },
  // 措辞要点（2026-09-26 修）：不能说"人机接口全回路"——AGENTS.md 里 attention-e2e 自称
  // "人机三节点全回路"，答它完全合理（首跑实测即如此，属题目歧义而非模型错）。用该脚本自己的
  // 区分词"三载体"提问，答案才唯一。
  // 措辞要点（2026-09-26 第二次修）：不能说"客户端视觉改动"——client-load-smoke 的触发条件是
  // "客户端装配/入口改变"，把它读成答案完全合理（实测第二轮即如此）。用该脚本自己的区分特征
  // （"只能看、不能 keyless 断言的视觉"）提问，答案才唯一。
  { id: 'Q10', ask: '依赖图/面板里那些**只能看、不能 keyless 断言**的视觉事实、人机接口三载体（补料落盘／建议非阻塞落稿／规矩缺口回流 journal）、日期口径行为面，各该跑哪个脚本？', expect: [/dag-visual/, /human-loop-e2e/, /date-rule/] },
  { id: 'Q11', ask: '一个非平凡变更收尾时，除了改实现，还要动哪些文件或登记处？', expect: [/Note|implemented/, /docs|合同|owner/] },
  { id: 'Q12', ask: '长程自主执行的 goal 有哪两种写法？停止条件有哪几类？', expect: [/交付型/, /打磨型/, /预算|枯竭|卡住/] },
  // ── 完成判断链（2026-10-07 plugin-corpus-realignment 接线：四不等式与语义审形状从此进认证面）──
  // 措辞要点：不问「怎么算完成」那种宽问题（D15 已被 Q5/Q7 侧覆盖）——问四条链 + 语义审清单位置，
  // 答案锚在 dev-loop §2 完成判断链与 policy.md §P5 语义审清单，唯一。
  { id: 'Q13', ask: '完成判断链的四条（挂载/行为/安装/批准）各对应什么检查？语义审按哪个清单走、结果记在哪？', expect: [/preset-smoke/, /release-smoke|场景|判据/, /语义审/, /policy|P5|§13|清单/, /Note|收尾/] },
]

/**
 * 引用比对前的**排版归一化**——比的是"这段文字在不在文件里"，不是"排版是否逐字节一致"。
 * 防幻觉性质不变：内容仍须真实存在于该文件；被抹掉的只是渲染层差异。
 *
 * 三类归一化，各有 2026-09-26 的实测依据（都在同一轮里真实误杀过正确答案）：
 *   ① 空白（含换行）：命令表用空格对齐、正文按列宽折行 ⇒ 模型引用时自然规范化，或跨行取句。
 *   ② markdown 标记（`**` 与反引号）：模型引用时常常带上/去掉强调与代码标记。
 *   ③ **引号字形**：探针提示词要求"quote 里不要出现 ASCII 双引号、改用「」"，可源文件里就是
 *      `"`——于是任何引到带引号原文的答案**永远不可能通过**（自相矛盾的尺子）。统一映射成 `"`。
 */
const squash = (text: string): string => text
  // ① 注释前缀（源文件是代码：`//` / `*` / `/*` 是排版，不是原文语义）——实测模型引用脚本头注时
  //    自然跨行取句，会把下一行的 `// ` 前缀一并丢掉。
  .split('\n').map(line => line.replace(/^\s*(?:\/\/+|\*+\/?|\/\*+|>+)\s?/, '')).join('\n')
  // ② **所有空白**（不是"折叠成单空格"）：中文没有词边界，折行/对齐/缩进都不该算差异。
  //    实测两次误杀都出在这里——源文件折行处有个换行，模型引的时候自然没有那个空格。
  .replace(/\s+/g, '')
  .replace(/\*\*|`/g, '')
  // 码点显式写死：弯引号 U+201C/U+201D 与 ASCII U+0022 长得几乎一样，写成字面量极易被静默改成
  // ASCII（2026-09-26 实测踩过——正则里三个码点全成了 0x22，于是带 “ ” 的原文永远匹配不上）。
  .replace(/[\u0022\u201c\u201d\u201e\u00ab\u00bb\u300c\u300d\u300e\u300f]/g, '"')
  .trim()

/**
 * Check each answer independently plus literal source evidence; this is not a semantic proof.
 * @param reply - Whole final response: JSON object, optionally fenced as JSON.
 * @param readSource - Read only an allowed current repository source.
 * @returns Machine-check results, never human approval.
 */
export function evaluateEntryProbe(
  reply: string,
  readSource: (path: string) => string,
  options: { expectedTag?: string | undefined } = {},
): EntryProbeResult {
  const { expectedTag } = options
  const questions = expectedTag === undefined
    ? ENTRY_QUESTIONS
    : ENTRY_QUESTIONS.map(q => q.id !== 'Q4'
      ? q
      : { ...q, expect: [new RegExp(expectedTag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), ...q.expect.slice(1)] })
  let value: ParsedEntryReply | null | undefined
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n```\s*$/i.exec(reply.trim())
  const body = fenced ? String(fenced[1]) : reply.trim()
  try { value = JSON.parse(body) as ParsedEntryReply | null | undefined } catch (error: unknown) {
    const errMsg = errorMessage(error)
    // 诊断要指位置（2026-09-26 实证）：首跑时模型把 12 题全答对了、还报了 6 条真矛盾，
    // 只因正文里写了一处 `「"""历史维护记录"""」`（未转义的 ASCII 双引号）⇒ 整份判 0/12，
    // 而原报错只有一句"必须是完整 JSON"，人得手工二分定位。全有或全无是**有意的**
    // （不做全文兜底/跨题匹配），但失败必须 fail-loud 到能一眼改。
    const at = /position (\d+)/.exec(errMsg)?.[1]
    const idx = at === undefined ? -1 : Number(at)
    const near = idx < 0 ? '' : `；出错处附近：…${body.slice(Math.max(0, idx - 60), idx + 60)}…`
    // 分类（2026-09-26 实证）：**"JSON 主体完整、后面多了内容"** 绝大多数是**模型输出格式抖动**
    // （实测泄漏过工具调用标记 `</｜｜DSML｜｜ …>`）——题答对了，是格式问题。**判 0 仍是对的**
    // （判据不做全文兜底是有意的），但报错必须让人一眼分清"仓库答错"与"可重跑"。
    const trailing = /non-whitespace character after JSON/.test(errMsg)
    const hint = trailing
      ? '——**JSON 主体已完整、后面多了内容**：多为模型输出格式问题（工具调用标记/多余说明），**可重跑一次**；不是仓库问题'
      : ''
    return { passed: 0, failures: [`回答必须是完整 JSON；不使用全文兜底或跨题匹配（${errMsg}${near}${hint}）`] }
  }
  if (!value || typeof value !== 'object' || !Array.isArray(value.answers) || !Array.isArray(value.conflicts)) {
    return { passed: 0, failures: ['缺 answers/conflicts 数组'] }
  }
  const answers = value.answers as Array<ParsedEntryAnswer | null | undefined>
  const failures: string[] = []
  let passed = 0
  if (value.conflicts.length) failures.push(`报告了 ${value.conflicts.length} 个矛盾：${JSON.stringify(value.conflicts)}`)
  if (answers.length !== questions.length) failures.push(`必须恰好 ${questions.length} 个回答`)
  for (const q of questions) {
    const matches = answers.filter((answer): answer is ParsedEntryAnswer => answer?.id === q.id)
    if (matches.length !== 1) { failures.push(`${q.id}: 缺题或重复`); continue }
    const answer = matches[0]
    const errors: string[] = []
    if (answer?.status !== 'answered') errors.push('未解决')
    if (typeof answer?.answer !== 'string' || q.expect.some(pattern => !pattern.test(answer.answer as string))) errors.push('本题要点不全')
    if (!Array.isArray(answer?.evidence) || answer.evidence.length === 0) errors.push('缺来源原文')
    else for (const evidence of answer.evidence) {
      if (typeof evidence?.path !== 'string' || typeof evidence.quote !== 'string' || evidence.quote.trim().length < 8) {
        errors.push('来源需 path 和至少 8 字符的原文'); continue
      }
      try {
        // 模型常把长行用 … 截断（多轮实测：错位题目轮换、分数恒 10/12）——首尾 … 剥掉后
        // 仍要求逐字包含（截断引文的前/后缀同样是原文在场证据；中间挖空不算）。
        const quoted = squash(evidence.quote).replace(/^…+/, '').replace(/…+$/, '')
        if (quoted.length < 8 || !squash(readSource(evidence.path)).includes(quoted)) {
          errors.push(`原文不匹配：${evidence.path}（引的是：${squash(evidence.quote).slice(0, 60)}…）`)
        }
      } catch (error: unknown) { errors.push(`来源不可读：${evidence.path} (${errorMessage(error)})`) }
    }
    if (errors.length) failures.push(`${q.id}: ${errors.join('；')}`)
    else passed++
  }
  return { passed, failures }
}

/**
 * Require the coding instruction baseline, not the company-role handbook.
 * @param baseline - Text from logged agent-instructions baseline events.
 * @throws Throws when the entry probe is reading the wrong instruction chain.
 */
export function assertCodingBaseline(baseline: string): void {
  if (!baseline.includes('AGENTS.md — 本仓库的入口链') || !baseline.includes('vendor 铁律')) {
    throw new Error('指令基线缺开发仓库入口')
  }
  if (baseline.includes('# 梦之队 · 公司手册')) throw new Error('指令基线混入公司运行手册')
}
