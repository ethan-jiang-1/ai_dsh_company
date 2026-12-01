/**
 * Preset 网络通道不变量（BUG-425 守卫，keyless；跑法 = `pnpm test tests/presets`）。
 *
 * 为什么：BUG-425 的根子不是某句文案写错，而是「一次无沙箱开发环境的实测」被当成产品事实写进角色手册——
 * 「shell egress is not restricted」「不挡 shell 出网（curl+UA 直取 200 实证）」「能力探针 = 一次 `web_search`
 * + 一次 `bash curl`」进了 3 个 CEO skill 与 6 个 preset 注释。而在 `workspace-write` 下 bash 触网不在沙箱内，
 * 它是**一条 `danger-full-access` 申请**：角色越照手册办事，用户的审批卡被弹得越多（卡面写着「允许本次操作使用
 * danger-full-access 权限：能力探针：确认本机 shell 出网是否可用」）。手册教一次，每个回合都可能再来一张。
 *
 * 证明什么（五条断言，只读文本，不走模型）：
 *   ① `presets/**` 的 skill 正文与 preset 声明注释都不再断言 bash/curl 出网「不受限 / 不被拦」；
 *   ② 模型可见的 skill 正文里，凡出现能力探针指令（`capability probe`）的行，均不得同时出现 `bash` / `curl`；
 *   ③ 取证手册的第一通道是 `web_search` + `web_fetch`，且八个通道里没有以 bash/curl 命名的通道；
 *   ④ 出厂手册（`content/` 的 system prompt 注入面）不把 bash 写成「可用取证通道」——同一决定的两个 owner
 *      必须同口径（BUG-427：手册说「可用 bash 通道」，技能说「不许」⇒ 角色取靠前的 system prompt，老行为复燃）；
 *   ⑤ 录制的 skills catalog（`snapshots/replay/<scene>/replay/session.v4.jsonl`）里，presets 每个技能的描述与现行
 *      `SKILL.md` frontmatter 逐字同源（BUG-426：改了 description 不重录，回放判据对着旧组合报红）；
 *   ⑥ **公司产品面不许挂 shell**（BUG-428 根修）：9 个 preset 一律不声明 `tool-bash`——公司工作的输入输出全在
 *      workspace 内，`read`/`write`/`edit`/`glob`/`grep`/`read_image` 够用；而在 sandbox 后端不可用的主机上，
 *      每一次 bash 调用都是一张 `danger-full-access` 审批卡（委派成员连卡都弹不出来，只能空转到失败）。
 *   ⑦ 模型可见正文里凡提到 bash/shell 的行，必须是**禁止/否定**语境（本行或上一行带 never/not/do not 一类），
 *      不许出现「use web/bash」「let CMO use bash」这种邀请式句子。
 *
 * 不证明什么：模型是否真的不再选 bash（行为面——唯一可观察物是会话日志里的审批事件，不在门禁内；见
 * [Note](../../notes/implemented/process/2026-12-01-network-never-via-bash.md)「未覆盖轴」）。
 * 也不判语义：它挡的是 2026-12-01 那批具体断言复发，不是「任何提到 bash 的句子」——否定式说明
 * （「a `curl` probe is not a capability check」）正是这条决定想要的写法。
 */
// 负例留证 2026-12-01：`git checkout 8668655b^ -- packages/company-pack/presets` 把 9 份修前正文放回真树 →
//   ① 命中 `shell egress is not restricted` / `does not block shell egress` / `不挡 shell 出网` 共 8 处；
//   ② 命中 `one web_search + one bash curl`；③ 首通道标题 = `bash curl direct (preferred)` ⇒ 三条断言全红。
//   `git checkout HEAD -- packages/company-pack/presets` 接回 → 全绿。BUG-425
// 负例留证 2026-12-01：断言先加、`content/AGENTS.md` 仍是旧句 → `pnpm test tests/presets` 红
//   （`content/AGENTS.md → approved \`bash\``）；把手册那句话改成工具通道口径 → 同一条命令绿。BUG-427
// 负例留证 2026-12-01：先加断言、`git checkout HEAD -- packages/company-pack/presets` 把 9 份修前 preset 放回真树 →
//   ⑥ 命中 9 条 `- id: tool-bash`（ceo/cfo/cmo/coo/vp-eng/vp-sales/worker/worker-orchestrator/quality-loop-producer），
//   ⑦ 命中 `assembling-the-team:91 → or let CMO use web/bash first`；两条同红。把 preset 改回无 shell 版 → 同命令绿。BUG-428
// 负例留证 2026-12-01：`git show 5b26cbbc:snapshots/replay/company-handbook-smoke/replay/session.v4.jsonl`
//   覆盖到真树（= 刷新前的旧 catalog）→ 第五条断言红（`fact-finding-playbook` 描述首差 `bash direct / …`）；
//   `git checkout HEAD --` 接回 → 绿。BUG-426
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'

const PRESETS = join(ROOT, 'packages/company-pack/presets')
const PLAYBOOK = join(PRESETS, 'ceo/skills/fact-finding-playbook/SKILL.md')

/** 模型可见的指令面：角色与 support preset 的 `SKILL.md`。 */
const SKILL = 'SKILL.md'
/** 同一指令面里按需加载的细则（`references/`、`templates/` 等都是模型会读到的 md）。 */
const MD = '.md'
/** preset 声明文件：YAML 注释不进模型上下文（维护者面），但与 skill 同属内容面，同一批断言一起扫。 */
const PRESET_YML = 'agent.cordis.yml'

/** 递归收集 `presets/` 下某文件名的全部路径（绝对路径）；`name` 以 `.` 开头时按后缀匹配。 */
function collect(dir: string, name: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) { collect(full, name, out); continue }
    const matched = name.startsWith('.') ? entry.name.endsWith(name) : entry.name === name
    if (matched) out.push(full)
  }
  return out
}

/** 网络处境词：谁在谈"出网"。 */
const EGRESS = String.raw`(?:shell|bash|curl|出网|egress)`
/** 否定受限词：2026-12-01 前的三种写法各占一种（not restricted / does not block / 不挡）。 */
const NOT_LIMITED = String.raw`(?:不受限|不被拦|不拦|不挡|unrestricted|not\s+restricted|not\s+blocked|does\s+not\s+block|doesn't\s+block)`
/** 断言 ①：「出网不受限」类断言 = 处境词与否定受限词在 40 字内共现（两个语序都算）。 */
const UNRESTRICTED_EGRESS = new RegExp(
  String.raw`(?:${EGRESS}[^\n]{0,40}${NOT_LIMITED}|${NOT_LIMITED}[^\n]{0,40}${EGRESS})`, 'i')

/** 断言 ②：能力探针指令的名词短语（否定句「is not a capability check」不含它）。 */
const PROBE_INSTRUCTION = /capability probe|能力探针/i
/** 断言 ②：探针里出现它就说明它在教 shell 取网（修前原文 = "one `web_search` + one `bash curl`"）。 */
const SHELL_NETWORK = /`?bash`?|\bcurl\b/i

/** 断言 ③：取证手册的编号通道行（`1. **…**` 起头），通道名 = 行首到第一个冒号。 */
const NUMBERED = /^\d+\.\s/

/** 出厂手册的注入面：`content/AGENTS.md` + 其按需细则 `content/generic/*.md`（都进 system prompt）。 */
const HANDBOOK = join(ROOT, 'packages/company-pack/content/AGENTS.md')
const CONTENT = join(ROOT, 'packages/company-pack/content')
const CONTENT_GENERIC = join(ROOT, 'packages/company-pack/content/generic')

/**
 * 断言 ④：把 bash 写成「可用取证通道」的原文形态。2026-12-01 前手册原句 = `use \`web_search\` or approved
 * \`bash\`/\`browser\` channels`；两种写法同属「把需审批的通道当可用通道」。
 */
const BASH_CHANNEL_PERMISSION = /approved\s+`?bash`?|`bash`\/`browser`\s+channels|可用\s*`?bash`?\s*通道/i

/**
 * 断言 ⑤：录制的会话轨迹（`replayJudges: full` 的场景逐字回放注入面）。
 * 范围 = **presets 的 skills catalog**；`.agents/skills`（测试资产定义面）按 500 字截断注入，
 * 不在本守卫的可判范围（那一边由回放车道兜底）。
 */
const REPLAY_ROOT = join(ROOT, 'snapshots/replay')
const RECORDED = 'session.v4.jsonl'

/** catalog 注入前会做 HTML 转义（`<company-content>` → `&lt;company-content&gt;`），比对前统一到同一形态。 */
function escapeHtml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

/** 取 SKILL.md frontmatter 的 `name` 与单引号标量 `description`（本仓 skill 均为单行单引号）。 */
function skillIdentity(text: string): { name: string; description: string } | undefined {
  const name = /^name:\s*(\S+)/m.exec(text)?.[1]
  const description = /^description:\s*'(.*)'\s*$/m.exec(text)?.[1]
  if (name === undefined || description === undefined) return undefined
  // 反斜杠在 JSON 里是 `\\` 转义，逐字比对会假红——那种情况交给回放车道兜底（头注已声明边界）。
  if (/\\/.test(description)) return undefined
  return { name, description: escapeHtml(description.replaceAll("''", "'")) }
}

describe('preset 网络通道不变量（BUG-425）', () => {
  const skillFiles = collect(PRESETS, SKILL)
  const presetYmls = collect(PRESETS, PRESET_YML)

  it('presets 正文与注释不断言 bash/curl 出网不受限（BUG-425）', () => {
    // fail-closed：路径改名/目录搬走后对象为 0 会静默假绿，这两条是本 spec 的扫描前置。
    expect(skillFiles.length).toBeGreaterThan(0)
    expect(presetYmls.length).toBeGreaterThan(0)
    const offenders: string[] = []
    for (const file of [...skillFiles, ...presetYmls]) {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        const hit = UNRESTRICTED_EGRESS.exec(line)
        if (hit !== null) offenders.push(`${relative(ROOT, file)} → ${hit[0]}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('能力探针指令不教 bash/curl 取网（BUG-425）', () => {
    // 按需加载的细则同样是模型可见面（references/templates 都随 skill 读入），一并扫。
    const instructionFiles = collect(PRESETS, MD)
    expect(instructionFiles.length).toBeGreaterThan(skillFiles.length)
    const offenders: string[] = []
    for (const file of instructionFiles) {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (!PROBE_INSTRUCTION.test(line)) continue
        const hit = SHELL_NETWORK.exec(line)
        if (hit !== null) offenders.push(`${relative(ROOT, file)} → ${hit[0]}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('取证手册第一通道是 web_search + web_fetch，没有 bash/curl 命名的通道（BUG-425）', () => {
    const text = readFileSync(PLAYBOOK, 'utf8')
    const numbered = text.split('\n').filter(line => NUMBERED.test(line))
    // 八通道 = 手册的通道骨架；编号被压平/格式漂移时不能静默过关。
    expect(numbered.length).toBeGreaterThan(5)
    const first = numbered.at(0) ?? ''
    expect(first).toContain('web_search')
    expect(first).toContain('web_fetch')
    const named = numbered
      .map(line => line.split(':').at(0) ?? '')
      .filter(title => /bash|curl/i.test(title))
    expect(named).toEqual([])
    // frontmatter 的通道顺序同样从 web_search 起（description 是模型选通道时先看到的序）。
    expect(text).toMatch(/^description: '.*web_search/m)
  })

  it('出厂手册不把 bash 写成可用的取证通道（BUG-427）', () => {
    const files = [HANDBOOK]
    for (const entry of readdirSync(CONTENT_GENERIC)) {
      if (entry.endsWith('.md')) files.push(join(CONTENT_GENERIC, entry))
    }
    // fail-closed：手册 + 六份 generic 细则是注入面的骨架，目录搬走后不能静默假绿。
    expect(files.length).toBeGreaterThan(1)
    const offenders: string[] = []
    for (const file of files) {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        const hit = BASH_CHANNEL_PERMISSION.exec(line)
        if (hit !== null) offenders.push(`${relative(ROOT, file)} → ${hit[0]}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('录制的 skills catalog 与现行 SKILL.md 描述同源（BUG-426）', () => {
    const skills = collect(PRESETS, SKILL)
      .map(file => skillIdentity(readFileSync(file, 'utf8')))
      .filter((identity): identity is { name: string; description: string } => identity !== undefined)
    const scenes = readdirSync(REPLAY_ROOT, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => join(REPLAY_ROOT, entry.name, 'replay', RECORDED))
      .filter(file => existsSync(file))
    expect(skills.length).toBeGreaterThan(0)
    expect(scenes.length).toBeGreaterThan(0)
    const offenders: string[] = []
    let matched = 0
    for (const scene of scenes) {
      const text = readFileSync(scene, 'utf8')
      for (const { name, description } of skills) {
        const marker = `- \`${name}\`: `
        for (let at = text.indexOf(marker); at !== -1; at = text.indexOf(marker, at + 1)) {
          matched += 1
          if (!text.startsWith(description, at + marker.length)) {
            const seen = text.slice(at + marker.length, at + marker.length + 60)
            offenders.push(`${relative(ROOT, scene)} → ${name}: ${seen}…`)
          }
        }
      }
    }
    // fail-closed：一条 catalog 都没扫到 = 录制被搬走或格式变了，不能静默假绿。
    expect(matched).toBeGreaterThan(0)
    expect(offenders).toEqual([])
  })

  it('公司 preset 一律不挂 shell（BUG-428）', () => {
    // 根修判据：不是「少用 bash」，是**产品面没有 bash 这条通道**。声明面只认 YAML 行，
    // 注释（`# … 故本 preset 不声明 tool-bash`）不算声明。
    const offenders: string[] = []
    for (const file of presetYmls) {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (/^\s*#/.test(line)) continue
        if (/^\s*-\s*id:\s*tool-bash\s*$/.test(line) || /^\s*name:\s*'@deepseek-ai\/dsh-tool-bash'/.test(line)) {
          offenders.push(`${relative(ROOT, file)} → ${line.trim()}`)
        }
      }
    }
    expect(presetYmls.length).toBeGreaterThan(0)
    expect(offenders).toEqual([])
  })

  it('公司内容面不再承诺会话库检索（session_search 已从本部署摘除）', () => {
    // BUG-430：那个工具在真实 home 上一次也回不来（30s/120s/300s 全超时），已从 cordis.patch.yml 摘除。
    // 承诺还在 = 角色每次查历史白烧一轮并挂 5 分钟（与 bash 那条同一失败类：内容承诺了机制做不到的事）。
    // 覆盖 = **全部模型可见面**：presets 的 SKILL/yml + content 下的每一份 .md（手册、generic、模板、合同）。
    const contentMd: string[] = []
    const walkMd = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) { walkMd(full); continue }
        if (entry.name.endsWith('.md')) contentMd.push(full)
      }
    }
    walkMd(CONTENT)
    // fail-closed：一层都没扫到 = 路径写错，不能静默假绿。
    expect(contentMd.length, 'content/**/*.md 一份都没扫到——扫描路径或目录结构变了').toBeGreaterThan(40)
    const offenses: string[] = []
    for (const file of [...collect(PRESETS, SKILL), ...collect(PRESETS, PRESET_YML), ...contentMd]) {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (line.includes('session_search')) offenses.push(`${relative(ROOT, file)} → ${line.trim().slice(0, 100)}`)
      }
    }
    expect(offenses).toEqual([])
    // 补丁里也不许再挂那三行（只看声明行，注释里的来龙去脉不算）
    const patch = readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8')
    const declared = patch.split('\n').filter(line => !/^\s*#/.test(line)).join('\n')
    for (const id of ['company-session-search', 'company-session-query-sqlite', 'company-tool-session-query']) {
      expect(declared.includes(id), `patch 仍在声明 ${id}`).toBe(false)
    }
  })

  it('模型可见正文不邀请角色用 shell（BUG-428）', () => {
    // 判据：凡是提到 bash/shell 的行，必须是禁止语境。允许的写法 = 本行或上一行带否定词
    // （never / not / don't / do not / without / avoid / 不 / 禁止）。邀请式句子（「use web/bash」）红。
    const NEGATION = /\b(never|not|don't|do not|does not|without|avoid|no longer)\b|不要|禁止|不许|绝不/
    const SHELL_WORD = /\bbash\b|\bshell\b/i
    const offenders: string[] = []
    for (const file of collect(PRESETS, MD)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, index) => {
        if (!SHELL_WORD.test(line)) return
        const previous = lines[index - 1] ?? ''
        if (NEGATION.test(line) || NEGATION.test(previous)) return
        offenders.push(`${relative(ROOT, file)}:${String(index + 1)} → ${line.trim().slice(0, 120)}`)
      })
    }
    expect(offenders).toEqual([])
  })
})
