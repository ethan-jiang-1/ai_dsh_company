/**
 * 测试资产的 lane 注册表（唯一家）。
 *
 * 为什么在这：`tests/` 的分层守卫禁止 spec import `checks|probes|tools` 下的驱动脚本，
 * 但允许 `tools/lib/`（无副作用纯逻辑）。注册表既要被三个 runner 读（fast / 按面 pre-push / 每周全量），
 * 又要被 `tests/repo/budget/asset-lanes.spec.ts` 与 `tests/repo/budget/test-census.spec.ts` 机械校验，所以住这里——
 * 数据 + 纯匹配函数，import 无副作用、不起进程、不读盘。
 *
 * 唯一家纪律：lane 成员与失败类只在本文件出现一次；runner 从 FAST / SURFACE_RULES / ASSETS / PROBES 读，
 * 文档只链接本文件。手抄第二份清单必漂。
 *
 * 字段：
 * - name          冒烟文件名去掉 `.<suffix>.ts`（对应 `checks/lanes/<name>.<suffix>.ts`）或探针名
 * - kind          classic（纯 node）| browser（playwright）| model（要 DEEPSEEK_API_KEY）| tool（非自跑检查）| probe
 * - lanes         参与的自动 lane：fast | surface | weekly；空数组 = 明确手动
 * - nodeArgs      启动参数（要读 TS 源码/workspace 包时带 --import tsx/esm）
 * - ciSafe        能否在干净 CI（macOS 全量 setup 之后）跑；只在 classic + weekly 时有意义
 * - why           一句话：它守住什么（给人看，不参与判据）
 * - manualReason  lanes 为空时必填：为什么不进自动 lane
 * - shape         example | generator | model | meta
 * - replaceBy     被哪个资产替代（— = 无）
 * - retireWhen    退役条件（— = 未排期）
 */

export const LANES = ['fast', 'surface', 'weekly']

export const KINDS = ['classic', 'browser', 'model', 'tool']

const TSX = ['--import', 'tsx/esm']

/** 13 类失败词表（DSH 05 的 12 类投影 + 产品 Agent 行为合规）+「未分类」；失败类决策表 = tests/failure-classes.md。 */
export const FAILURE_CLASSES = [
  '纯逻辑',
  '注册生命周期',
  '导出形态',
  '工具定义',
  '模型可见文本',
  '会话持久化',
  'provider',
  '子进程并发',
  'client UI',
  '配置组合',
  '性能',
  '文档指针',
  'Agent行为合规',
  '未分类',
]

export type LaneName = 'fast' | 'surface' | 'weekly'
export type AssetKind = 'classic' | 'browser' | 'model' | 'tool' | 'probe'
export type AssetShape = 'example' | 'generator' | 'model' | 'meta'

export interface AssetDefinition {
  name: string
  kind: AssetKind
  domain?: string
  lanes: string[]
  nodeArgs?: string[]
  ciSafe: boolean
  shape?: AssetShape
  replaceBy?: string
  retireWhen?: string
  why?: string
  manualReason?: string
  failureClass?: string
}

export interface DefineExtra {
  nodeArgs?: string[]
  ciSafe?: boolean
  shape?: AssetShape
  replaceBy?: string
  retireWhen?: string
  why?: string
  manualReason?: string
}

/** 冒烟与探针的失败类唯一映射（W4 起全量显式分类，零「未分类」负债；新增资产必须同 diff 判定）。 */
export const FAILURE_CLASS_BY_NAME: Readonly<Record<string, string>> = {
  // ── 冒烟（21；Wave 3 下沉 4 条 ciSafe:false 重车道 + 合并重叠车道 30 → 21）──────
  'workflow-contract': '工具定义',
  'present-catalog': '会话持久化',
  'company-root-process': '子进程并发',
  'snapshot-motion': '会话持久化',
  'client-load': 'client UI',
  'preset': '配置组合',
  'replay': '会话持久化',
  'company-entry': '配置组合',
  'install-lifecycle': '配置组合',
  'isolation-matrix': '配置组合',
  'ui-scene': 'client UI',
  'channel-matrix': '配置组合',
  'release': '导出形态',
  'probe': '模型可见文本',
  'delegation': '工具定义',
  'behavior-eval': 'Agent行为合规',
  'attention-e2e': '模型可见文本',
  'human-loop-e2e': '模型可见文本',
  'entry-probe': '文档指针',
  'generative': '文档指针',

  // ── analyze 探针（5，2026-11-29 Eval Wave 1 退役 session-log-export-probe 与 propose-sampler-probe）──
  'ask-latency-probe': '会话持久化',
  'diagnose-probe': '会话持久化',
  'explore-evidence-probe': '会话持久化',
  'notes-audit-probe': '文档指针',
  'orient-probe': '会话持久化',

  // ── browser-visual 探针（1：核心 CDP 引擎，其余 55 支旧探针已于 2026-11-29 Wave 1 退役）──
  'cdp-probe': 'client UI',
}

/**
 * 某资产的失败类；未登记返回「未分类」（census 与 test-census.spec 会直接判红）。
 * @param {string} name
 * @returns {string}
 */
export function failureClassOf(name: string): string {
  return FAILURE_CLASS_BY_NAME[name] ?? '未分类'
}

function define(name: string, kind: Exclude<AssetKind, 'probe'>, lanes: string[], extra: DefineExtra = {}): AssetDefinition {
  return {
    name,
    kind,
    lanes,
    nodeArgs: extra.nodeArgs ?? [],
    ciSafe: extra.ciSafe ?? kind === 'classic',
    shape: extra.shape ?? 'example',
    replaceBy: extra.replaceBy ?? '—',
    retireWhen: extra.retireWhen ?? '—',
    ...(extra.why ? { why: extra.why } : {}),
    ...(extra.manualReason ? { manualReason: extra.manualReason } : {}),
  }
}

function defineProbe(name: string, domain: string): AssetDefinition {
  return {
    name,
    kind: 'probe',
    domain,
    lanes: [],
    ciSafe: false,
    manualReason: `调试探针：${domain} 域按需跑（触发见头注「何时跑」）`,
    failureClass: failureClassOf(name),
  }
}

export const ASSETS: AssetDefinition[] = [
  // ── fast lane（按改动面在 pre-push 触发；只收 ≤10s、稳定、keyless）───────────
  define('workflow-contract', 'classic', ['fast', 'surface', 'weekly'], {
    nodeArgs: TSX,
    why: 'workflow/subagent 引擎的 schema 分支与重试语义',
  }),
  define('present-catalog', 'classic', ['fast', 'surface', 'weekly'], {
    nodeArgs: TSX,
    why: 'present 事件 → catalog/账本接线',
  }),
  define('company-root-process', 'classic', ['fast', 'surface', 'weekly'], {
    why: 'company-root 原子写 / lease 接管 / 同文件并发写 / 同 home 双进程 writer lease 竞争',
  }),
  define('snapshot-motion', 'classic', ['fast', 'weekly'], {
    why: 'snapshot-motion CLI 与 workspace capture 接线',
  }),
  // ── surface lane（改到对应面时由 pnpm smoke:surface 收口验证 + release:verify 强制兜底；见 SURFACE_RULES）──
  define('client-load', 'browser', ['surface', 'weekly'], {
    why: '真页面零挂载失败（client 装配/入口改动的完成定义一部分）',
  }),
  define('preset', 'classic', ['surface', 'weekly'], {
    why: 'preset 真挂载、六角色 + 五 support 的完成定义；含 S1 两节点 keyless consult 阶段',
    // ciSafe:false（2026-11-17 weekly --ci 实证 11 红）：需要已装 pack 的 dev home company profile，
    // 干净 CI 无安装态。按 fresh-clone.yml 头注「按实际结果标 ciSafe:false + 理由，不删资产」。
    ciSafe: false,
    manualReason: '需要已装 pack 的 dev home profile（干净 CI 无安装态）；本地 smoke:surface / release:verify / smoke:all 不受影响',
  }),
  define('replay', 'classic', ['surface', 'weekly'], {
    nodeArgs: TSX,
    why: '合成 keyless 回放矩阵（foundation + CEO/VP-Eng/CFO/support 四角色原型；日志/sidecar/prd-gate oracle）',
  }),

  // ── weekly lane（每周全量 keyless；不在 push 时跑，但最多陈旧 7 天）──────────
  define('company-entry', 'classic', ['weekly'], {
    why: '真 tarball 装 profile → dsh --profile company → workspace/公司状态（1–2 分钟）',
    // ciSafe:false（2026-11-17 weekly --ci 实证）：需要 _dist 发布 tarball，CI 不导出 _dist。
    ciSafe: false,
    manualReason: '需要 _dist 发布 tarball（CI 不导出 _dist）；本地跑法与证据面不变',
  }),
  define('install-lifecycle', 'classic', ['weekly'], {
    why: '多 home 隔离、profile patch / 第二 bundle 组合行、坏 add 保数据与运行中升级 V2 完整生命周期',
    ciSafe: false,
    manualReason: '需要 _dist 发布 tarball + 多 home/profile 真安装态（干净 CI 无 _dist）；本地跑法与证据面不变',
  }),
  define('isolation-matrix', 'classic', ['weekly'], {
    why: 'workspace 解析 / 外部空格中文盘 / 搬家 RPC 恢复 / 身份落点 / 停写的隔离矩阵',
    ciSafe: false,
    manualReason: '需要 DSH_HOME dev 态（干净 CI 无）；本地跑法与证据面不变',
  }),
  define('ui-scene', 'browser', ['weekly'], {
    why: '真页面 9 页签 + 活跃会话 16px 几何 + 早/中段客户端错误环落盘 + 金样（隔离档）',
  }),

  // ── 明确手动（lanes 为空；manualReason 必填）────────────────────────────────
  define('channel-matrix', 'classic', [], {
    why: '安装通道矩阵（global/npm 通道）',
    manualReason: '要真实全局 dsh + 网络 + 已导出 _dist；发布前手动跑 --channel all',
  }),
  define('release', 'classic', [], {
    why: '发布形状：构建 → npm pack → 干净 profile 安装 → built 入口 boot',
    manualReason: '分钟级构建 + pack；由 release --verify 调度，不进每周 sweep',
  }),
  define('probe', 'model', [], {
    why: '角色挂接与连通性（ping 档：session/create + turn/end + 回话 + 人格进 system/message）',
    manualReason: '真模型连通档（~6s；仅验挂载/回话/人格），按角色/preset 改动触发',
  }),
  define('delegation', 'model', [], {
    why: '模型可见工具目录与 shadow 边界',
    manualReason: '真模型 1 条 prompt（升 pin 或委托边界改动时）',
  }),
  define('behavior-eval', 'model', [], {
    shape: 'model',
    why: 'DSH-SDK 隔离多跑行为评估（Rc/Mb=0 + Minefield + pass^k + 条件 NFR；吸收原 product-team-e2e 为不喂答案场景）',
    manualReason: '真模型 ~$1–3/repeat=3（--mock 支持无 key 闭环）；按行为判据/preset 职责/delegation 改动验收触发',
  }),
  define('attention-e2e', 'model', [], {
    why: '人机三节点全回路（触线→审批→面板→人批→继续）',
    manualReason: '真模型 + 多用户并发 lane，人工在场时跑',
  }),
  define('human-loop-e2e', 'model', [], {
    why: '人机接口三载体（补料落盘／建议非阻塞落稿／规矩缺口回流）',
    manualReason: '真模型 + 真浏览器 ~$1–2，人工在场时跑',
  }),
  define('entry-probe', 'model', [], {
    why: '入口链 13 题的认证档答卷归档',
    manualReason: '真模型认证档；入口链文档改动后手动跑',
  }),
  define('generative', 'classic', ['weekly'], {
    why: '1000 seeded 文档 × mdast 真值差分 + 4 消费者契约差分 + 门禁分支 mutation + src/lib 核心 3 模块 7 定向 BUG 变异',
    shape: 'generator',
  }),
]

/** fast lane 的成员顺序（保持既有 4 条不变；新增要走评审，不许悄悄变长）。 */
export const FAST = ['workflow-contract', 'present-catalog', 'company-root-process', 'snapshot-motion']

/**
 * pre-push hook 每次都跑的无条件步骤（封闭词表）。
 *
 * 2026-11-27（BUG-406）：热路径收敛为「verify 无条件 + 其余按出站改动面由 planPrePush 精准触发」，
 * 全量覆盖率棘轮 `coverage:ratchet` 下沉至 `release:verify`、每周 CI 与手动执行，不再每次 push 重扫全量 305 份 spec。
 * 词表（UNCONDITIONAL_STEPS + SCOPED_STEPS）与 `.githooks/pre-push` 及 `planPrePush` 机械核对（asset-lanes.spec）。
 */
export const UNCONDITIONAL_STEPS = ['verify']

/** pre-push 按出站改动面精准触发的步骤（每项均须是根 package.json 可直接 `pnpm <step>` 复跑的脚本，BUG-200）。 */
export const SCOPED_STEPS = ['typecheck', 'lint', 'dup', 'smoke:fast', 'test:checks', 'test:spec']

/**
 * 按面触发规则：改到 globs 命中的路径时，记为命中 `assets`（真入口面由开发收口 `pnpm smoke:surface` 与发版门 `pnpm release --verify` 执行，`pre-push` 仅打印非阻塞提醒）；
 * 没有额外 lane 的面必须写 `coveredBy`（取自 UNCONDITIONAL_STEPS ∪ SCOPED_STEPS）+ `why`，不许留空。
 *
 * 为什么有两种证据而不是只有 assets：选择器对未命中**静默返回空**，于是「这个面不需要额外
 * 真入口」与「这个面忘了登记」同形（BUG-186：src/lib 搬移没有触发 replay）。`coveredBy`
 * 让豁免也变成登记项：每条都要能对到 hook 无条件步骤或 `planPrePush` 对该面真实触发的窄步骤，
 * `asset-lanes.spec` 机械核对覆盖面完备且真实触发。
 * **进阶（2026-11-17 BUG-206）**：能对到步骤还不够——步骤必须真的加载/解析该面。
 * `probes/**` 的 coveredBy 含 `test:spec`（`planPrePush` 精准运行 `entry-import-graph.spec.ts` 逐条解析
 * 每个探针的本地 import）；只写 `verify` 而 verify 不加载探针，就是「有登记 ≠ 被执行」。
 * 规则从窄到宽排列；同一 asset 被多条命中只跑一次。
 * 成本纪律：assets 合计应 ≤ 30s；更贵的真入口（company-entry ~1–2 min、release 分钟级）
 * 与全量覆盖率棘轮（`coverage:ratchet`）留在发布前 / weekly / 手动档，不塞进 push 热路径。
 */
export interface SurfaceRule {
  globs: string[]
  assets?: string[]
  coveredBy?: string[]
  why?: string
}

export const SURFACE_RULES: SurfaceRule[] = [
  {
    globs: ['packages/company-pack/src/client/**'],
    assets: ['client-load'],
    why: 'client 装配/入口改动 → 真页面零挂载失败',
  },
  {
    globs: ['packages/company-pack/presets/**'],
    assets: ['preset'],
    why: 'persona/skill/组合行改动 → preset 真挂载完成定义',
  },
  {
    globs: ['packages/company-pack/content/**'],
    assets: ['replay'],
    why: '只读注入面改动 → 合成回放场景的注入/世界判据',
  },
  {
    globs: ['packages/company-pack/src/lib/**'],
    assets: ['replay'],
    why: 'lib 是回放车道的读模型来源（replay 直接 import presence 构建产物）；源码分组搬移会在这里炸（BUG-185）',
  },
  {
    globs: ['packages/company-pack/src/index.ts', 'packages/company-pack/cordis.patch.yml'],
    assets: ['preset'],
    why: '包入口 / bundle 组合行改动 → preset 真挂载（注册面/组合行的完成定义）',
  },
  {
    globs: [
      'packages/company-pack/src/host/company-node/**',
      'tools/dev/team.ts',
      'tools/lib/dev/team.ts',
      'checks/lanes/preset.entry.ts',
    ],
    assets: ['preset'],
    why: 'S1 两节点 consult 路由/值班外壳/dev:team 改动 → preset lane 的 S1 keyless 两节点阶段',
  },
  {
    // 盲审 S5 / B2：源码/工具/门禁/测试/探针目录的说明与生成物索引归 docs-only 快速路径（与 planPrePush 一致），
    // 须排在 src/host/**、tools/**、checks/**、tests/**、probes/** 之前，避免先命中宽规则的 coveredBy。
    globs: [
      'packages/company-pack/src/**/README.md',
      'checks/README.md', 'checks/AGENTS.md', 'checks/INDEX.generated.md', 'checks/lib/**/*.md',
      'tools/README.md', 'tools/AGENTS.md', 'tools/deploy/**/*.md', 'tools/sim/**/*.md', 'probes/README.md',
      'tests/README.md', 'tests/AGENTS.md', 'tests/failure-classes.md',
      'tests/CENSUS.generated.md', 'tests/BUG-COVERAGE.generated.md', 'tests/fixtures/README.md',
    ],
    coveredBy: ['verify'],
    why: '源码/工具/门禁/测试/探针目录的说明与生成物索引 = 结构门禁 verify 覆盖（docs-only 快速路径，不触发代码步骤）',
  },
  {
    globs: ['packages/company-pack/src/host/**'],
    coveredBy: ['smoke:fast', 'test:spec', 'typecheck', 'verify'],
    why: 'host 由按面触发的 fast lane（present-catalog / company-root-process）+ vitest related 窄测 + 增量 typecheck + verify 覆盖；全量覆盖率与 company-entry 归发布前/weekly',
  },
  {
    globs: ['tools/**', 'checks/**'],
    coveredBy: ['test:checks', 'test:spec', 'verify'],
    why: '工具/门禁面：按面触发门禁自测 test:checks + vitest related/入口图 spec + 结构门禁 verify；盘上没有更便宜的真入口',
  },
  {
    globs: ['tests/checks/**'],
    coveredBy: ['test:checks', 'verify'],
    why: '门禁自测文件改动由按面触发的 test:checks（vitest.checks.config.ts）+ verify 覆盖',
  },
  {
    globs: ['tests/**'],
    coveredBy: ['test:spec', 'verify'],
    why: '测试树（含夹具与测试支撑模块）改动由按面触发的 vitest 覆盖；再加 lane = 同一检查跑两遍',
  },
  {
    globs: ['packages/company-pack/locale/**'],
    assets: ['client-load'],
    why: '用户可见文案面：真页面仍要零挂载失败；文案断言由按面触发的 tests/client/i18n 覆盖',
  },
  {
    globs: ['packages/company-pack/package.json', 'packages/company-pack/tsconfig*.json', 'packages/company-pack/tsdown.config.ts', 'packages/company-pack/scripts/**'],
    coveredBy: ['test:spec', 'typecheck', 'verify'],
    why: '包元数据/构建配置/发布前脚本：按面触发 tests/repo/{pack,release} + 增量 typecheck + 结构门禁；发布档 release 是手动分钟级',
  },
  {
    globs: ['packages/company-pack/LICENSE', 'packages/company-pack/icon.svg'],
    coveredBy: ['verify'],
    why: '随包静态资产：pack-shape 与发布面门禁',
  },
  {
    globs: ['.oxlintrc.json', '.jscpd.json'],
    coveredBy: ['lint', 'dup', 'verify'],
    why: 'lint / dup 配置文件改动 → 触发 lint + dup + 结构门禁',
  },
  {
    globs: ['.dockerignore'],
    coveredBy: ['test:spec', 'verify'],
    why: '容器构建排除面由 deploy-assets.spec + 结构门禁覆盖；真镜像验收按需跑 tools/deploy/verify-docker.ts',
  },
  {
    // 2026-12-03：旧 runtime README 已退役并整树忽略，保留此处仅用于删档 diff 分类（同下方退役目录规则）。
    globs: ['market-index*.json', '_dist/**', 'runtime/harness-home/README.md', '.*'],
    coveredBy: ['verify'],
    why: '市场索引暂存/生成手册/退役 runtime README 删档分类/根 dotfile：结构与发布面门禁 verify 覆盖',
  },
  {
    // 2026-11-17 BUG-206：`coveredBy` 不是口头豁免——它必须点名一条**真执行/解析该面**的步骤。
    // 2026-11-27 BUG-406：planPrePush 命中 probes/** 时精准触发 tests/repo/structure/entry-import-graph.spec.ts，
    // 逐条解析每个探针的本地 import（可解析 ≠ 运行时跑通），不再为此重跑全量 305 份 spec 覆盖率。
    globs: ['probes/**'],
    coveredBy: ['test:spec', 'verify'],
    why: '探针入口图由 planPrePush 精准触发 tests/repo/structure/entry-import-graph.spec.ts 逐条解析本地 import（可解析 ≠ 运行时跑通）；verify 管头注/结构；真探针按头注手动跑',
  },
  {
    // 2026-11-18 BUG-228：源码侧 shipped 面由 shipped-links 门禁在 verify 下检查；真实 tarball 由 release:shape 判。
    globs: ['packages/company-pack/README.shipped.md'],
    coveredBy: ['verify'],
    why: '源码侧 shipped shape（README.shipped 链接/pnpm、presets/cordis/content dev 限定、patch 目标）由 checks/gates/shipped-links.ts 在 verify/run-gates 下检查；真实 tarball 由 release:shape 判',
  },
  {
    // BUG-1137（2026-12-24）：评测语料 / 金标、回放夹具与 UI 金样是契约数据，不再归 docs-only 快速路径。
    globs: ['snapshots/corpora/**'],
    coveredBy: ['test:spec', 'verify'],
    why: '评测语料与金标答案改动 → 消费该语料的 keyless 契约 spec（corpus/校准校验）+ verify',
  },
  {
    globs: ['snapshots/replay/**', 'snapshots/visual/**'],
    coveredBy: ['test:spec', 'verify'],
    why: '回放夹具与 UI 金样改动 → 回放逻辑与 UI 金样契约 spec + verify（真浏览器 --expected 由 CI 跑）',
  },
  {
    globs: ['snapshots/**'],
    coveredBy: ['verify'],
    why: '快照 README、探针回执与历史归档证据归 verify 结构门（corpora/replay/visual 契约面由上方规则另触发 test:spec）',
  },
  {
    // 退役前缀（2026-11-30 启动配置并入 tools/）：这条 glob 留着只为分类**删除旧路径**的改动面，
    // 否则删旧目录里的 README 这类无配对重命名的删除会落「未分类」被 pre-push fail-closed 拦住。
    globs: ['docs/**', 'notes/**', '_backlog/**', 'AGENTS.md', 'README.md', 'LICENSE', 'CODING_STANDARDS.md', 'GLOSSARY.md', 'tests/README.md', 'packages/company-pack/README.md', 'packages/company-pack/AGENTS.md', '.agents/**', 'tools/dev/overlays/**', 'run/**', 'snapshots/README.md', 'CHANGELOG.md', 'runtime/README.md', 'packages/company-pack/src/README.md'],
    coveredBy: ['verify'],
    why: '文档/指针/技能/运行配置/快照 = 结构门禁 verify 的射程（docs-only 快速路径不跑 tsc/vitest）',
  },
  {
    globs: ['.github/**'],
    coveredBy: ['verify', 'test:spec'],
    why: 'CI 工作流改动 = verify（脚本路径/门禁）+ 读工作流的 4 条合同 spec（不牵连 typecheck 与无关 spec）',
  },
  {
    globs: [
      'package.json',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
      'tsconfig*.json',
      'vitest.config.ts',
      'vitest.checks.config.ts',
      '.githooks/**',
      'vendor/**',
    ],
    coveredBy: ['verify', 'typecheck', 'test:spec'],
    why: '根配置/锁文件/hook/vendor 指针 = verify + 增量 typecheck + tests/repo 合同回归；vendor 内容只读（双门禁）',
  },
  {
    globs: ['CLAUDE.md', '.claude/**'],
    coveredBy: ['verify'],
    why: '已退役根目录兼容入口的删档提交仍会进入 pre-push diff：保留 verify 覆盖使删档推送通过 fail-closed 分面检查',
  },
]
// 为什么后若干条用 coveredBy 而不是 assets：它们的证据是 hook 的无条件 verify 或按面精准触发的
// fast lane / typecheck / test:checks / 窄 vitest，再列一次 = 同一检查跑两遍；而昂贵的真入口
// （company-entry ~1–2 min、release 分钟级）与全量覆盖率棘轮（coverage:ratchet）属发布前/weekly/手动档，
// 塞进 push 热路径违背成本边界。写下 `coveredBy` 是为了让「有意不进 push」不再与「忘了登记」同形。

const compiledGlobCache = new Map<string, RegExp>()

/** 把 glob 转成锚定的正则（带进程内缓存）；支持 `**`（跨段）、`*`（段内）、`?`（单字符）。 */
export function globToRegExp(glob: string): RegExp {
  const cached = compiledGlobCache.get(glob)
  if (cached !== undefined) return cached
  let out = ''
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob.charAt(i)
    if (char === '*') {
      if (glob[i + 1] === '*') {
        // `**/` 吃掉零或多段；裸 `**` 吃掉任意字符
        if (glob[i + 2] === '/') {
          out += '(?:.*/)?'
          i += 2
        } else {
          out += '.*'
          i += 1
        }
        continue
      }
      out += '[^/]*'
      continue
    }
    if (char === '?') {
      out += '[^/]'
      continue
    }
    out += char.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  const regex = new RegExp(`^${out}$`)
  compiledGlobCache.set(glob, regex)
  return regex
}

/** 路径是否命中任一条 glob。 */
export function matchesAny(globs: readonly string[], path: string): boolean {
  return globs.some(glob => globToRegExp(glob).test(path))
}

export interface SurfaceMatch {
  asset: string
  glob: string
  path: string
  why?: string
}

export interface SurfaceCoveredEntry {
  glob: string
  path: string
  coveredBy: string[]
  why?: string
}

export interface SurfaceSelection {
  assets: string[]
  matches: SurfaceMatch[]
  covered: SurfaceCoveredEntry[]
  unseen: string[]
}

/**
 * 从变更路径选出要跑的 surface 资产，并返回「显式豁免」与「完全未分类」两种结果。
 */
export function selectSurfaces(paths: readonly string[], rules: readonly SurfaceRule[] = SURFACE_RULES): SurfaceSelection {
  const assets: string[] = []
  const matches: SurfaceMatch[] = []
  const covered: SurfaceCoveredEntry[] = []
  const seen = new Set<string>()
  const coveredPaths = new Set<string>()
  for (const rule of rules) {
    for (const path of paths) {
      if (!matchesAny(rule.globs, path)) continue
      const glob = String(rule.globs.find(entry => globToRegExp(entry).test(path)))
      for (const asset of rule.assets ?? []) {
        const key = `${asset}\u0000${path}`
        if (seen.has(key)) continue
        seen.add(key)
        matches.push({ asset, glob, path, ...(rule.why ? { why: rule.why } : {}) })
        if (!assets.includes(asset)) assets.push(asset)
      }
      // 规则从窄到宽排列：已由更窄规则显式 covered 的路径不再叠加更宽规则的 coveredBy（盲审 S5）。
      if (rule.coveredBy && rule.coveredBy.length > 0 && !coveredPaths.has(path)) {
        coveredPaths.add(path)
        covered.push({ glob, path, coveredBy: [...rule.coveredBy], ...(rule.why ? { why: rule.why } : {}) })
      }
    }
  }
  const classified = new Set([...matches.map(match => match.path), ...covered.map(entry => entry.path)])
  const unseen = paths.filter(path => !classified.has(path))
  return { assets, matches, covered, unseen }
}

export interface PrePushPlan {
  docsOnly: boolean
  steps: string[]
  relatedFiles: string[]
  targetedSpecs: string[]
}

/**
 * 按出站变更路径生成 pre-push 热路径的精准执行计划（BUG-406，纯逻辑）。
 *
 * 原则：
 * - `verify` 永远无条件在 hook 首步执行；
 * - docs-only 变更不跑 tsc / lint / dup / smoke:fast / test:checks / vitest（秒级放行）；
 * - 代码/测试/工具/门禁/探针变更只跑受影响面的检查 + `vitest related` / 定向 spec，不重跑全量 V8 覆盖率；
 * - `probes/**` 必触发 `tests/repo/structure/entry-import-graph.spec.ts`（保持 BUG-206 真解析入口图承诺）。
 */
export function planPrePush(paths: readonly string[]): PrePushPlan {
  const stepSet = new Set<string>()
  const relatedFiles = new Set<string>()
  const targetedSpecs = new Set<string>()

  for (const path of paths) {
    if (path.startsWith('packages/company-pack/src/') && !path.endsWith('/README.md')) {
      stepSet.add('typecheck')
      stepSet.add('lint')
      stepSet.add('dup')
      stepSet.add('smoke:fast')
      stepSet.add('test:spec')
      relatedFiles.add(path)
      if (path === 'packages/company-pack/src/index.ts' || path === 'packages/company-pack/src/client/index.ts') {
        targetedSpecs.add('tests/repo/pack/pack-exports.spec.ts')
      }
      continue
    }
    if (path.startsWith('packages/company-pack/presets/') || path === 'packages/company-pack/cordis.patch.yml') {
      stepSet.add('smoke:fast')
      stepSet.add('test:spec')
      targetedSpecs.add('tests/presets')
      continue
    }
    if (path.startsWith('packages/company-pack/content/')) {
      stepSet.add('smoke:fast')
      stepSet.add('test:checks')
      stepSet.add('test:spec')
      targetedSpecs.add('tests/content')
      // 盲审 S3：content 改动同时影响 host 注入与自举合同，补齐 handbook/bootstrap-content 窄测。
      targetedSpecs.add('tests/host/prompt/handbook.spec.ts')
      targetedSpecs.add('tests/host/run-bundle/bootstrap-content.spec.ts')
      continue
    }
    if (path.startsWith('packages/company-pack/locale/')) {
      stepSet.add('test:spec')
      targetedSpecs.add('tests/client/i18n')
      continue
    }
    if (
      path === 'packages/company-pack/package.json'
      || /^packages\/company-pack\/tsconfig.*\.json$/.test(path)
      || path === 'packages/company-pack/tsdown.config.ts'
      || path.startsWith('packages/company-pack/scripts/')
    ) {
      stepSet.add('typecheck')
      if (/^packages\/company-pack\/tsconfig.*\.json$/.test(path)) stepSet.add('lint')
      stepSet.add('test:spec')
      targetedSpecs.add('tests/repo/pack')
      targetedSpecs.add('tests/repo/release')
      continue
    }
    if (path.startsWith('tests/checks/')) {
      stepSet.add('typecheck')
      stepSet.add('lint')
      stepSet.add('test:checks')
      continue
    }
    if (path.startsWith('tests/') && /\.spec\.tsx?$/.test(path)) {
      stepSet.add('typecheck')
      stepSet.add('lint')
      stepSet.add('test:spec')
      targetedSpecs.add(path)
      continue
    }
    // 盲审 B1(R2)：tests/fixtures/**（含 .md 与 .json 夹具，除 README.md）不得落 docsOnly，
    // 必须按盘上 5 组真实夹具定向映射到实际读取它们的消费者 spec。
    if (path.startsWith('tests/fixtures/') && path !== 'tests/fixtures/README.md') {
      stepSet.add('test:spec')
      targetedSpecs.add('tests/repo/budget/fixture-provenance.spec.ts')
      if (path === 'tests/fixtures/catalog.contract.json') {
        targetedSpecs.add('tests/client/contract/catalog-contract.spec.ts')
      } else if (path.startsWith('tests/fixtures/companies/')) {
        targetedSpecs.add('tests/host/run-bundle/company-fixture.spec.ts')
        targetedSpecs.add('tests/host/run-bundle/bootstrap.spec.ts')
        targetedSpecs.add('tests/client/ui/brand.spec.ts')
        targetedSpecs.add('tests/presets/product-type-coverage.spec.ts')
      } else if (path.startsWith('tests/fixtures/deliverables-r1/')) {
        targetedSpecs.add('tests/tools/deliverables-audit.spec.ts')
      } else if (path.startsWith('tests/fixtures/methods/')) {
        targetedSpecs.add('tests/tools/quality-loop.spec.ts')
      } else if (path === 'tests/fixtures/bundle-manifest-v1.json') {
        targetedSpecs.add('tests/host/run-bundle/bundle-manifest.spec.ts')
      } else {
        targetedSpecs.add('tests/host/run-bundle')
        targetedSpecs.add('tests/tools')
      }
      continue
    }
    if (path.startsWith('tests/') && path.endsWith('/bug-coverage-baseline.json')) {
      stepSet.add('test:spec')
      targetedSpecs.add('tests/repo/budget/bug-coverage.spec.ts')
      continue
    }
    if (path.startsWith('tests/') && !path.endsWith('.md')) {
      stepSet.add('typecheck')
      stepSet.add('lint')
      stepSet.add('test:checks')
      stepSet.add('test:spec')
      relatedFiles.add(path)
      continue
    }
    if ((path.startsWith('checks/') || path.startsWith('tools/')) && !path.endsWith('.md')) {
      if (/\.(?:ts|tsx|mts)$/.test(path)) stepSet.add('typecheck')
      stepSet.add('lint')
      stepSet.add('dup')
      stepSet.add('smoke:fast')
      stepSet.add('test:checks')
      stepSet.add('test:spec')
      // 盲审 B2：tools/lib 与 checks/lib 同样必须跑 entry-import-graph.spec.ts，防止改名/删除破坏探针或入口 import。
      targetedSpecs.add('tests/repo/structure/entry-import-graph.spec.ts')
      if (path === 'checks/lib/coverage-baseline.json') {
        targetedSpecs.add('tests/tools/coverage-baseline.spec.ts')
      } else if (
        path === 'checks/lib/static-audit-baselines.json' ||
        path === 'checks/lib/no-unknown-casts-baseline.json'
      ) {
        targetedSpecs.add('tests/repo/budget/debt-ceiling.spec.ts')
      } else if (path.startsWith('checks/lib/') || path.startsWith('tools/lib/')) {
        relatedFiles.add(path)
        if (path.endsWith('.json')) targetedSpecs.add('tests/tools')
      }
      // BUG-831：部署与开发入口变动调度属主单测，避免跳过 deploy-assets / hub-backup / team / dev-instance。
      if (path.startsWith('tools/deploy/')) {
        targetedSpecs.add('tests/tools/deploy-assets.spec.ts')
        targetedSpecs.add('tests/tools/docker-stack.spec.ts')
        targetedSpecs.add('tests/tools/docker-verify.spec.ts')
        targetedSpecs.add('tests/tools/hub-backup.spec.ts')
      } else if (path.startsWith('tools/sim/')) {
        targetedSpecs.add('tests/tools/deploy-sim.spec.ts')
        targetedSpecs.add('tests/tools/sim-registry.spec.ts')
        targetedSpecs.add('tests/tools/pev-audit.spec.ts')
        targetedSpecs.add('tests/tools/deploy-assets.spec.ts')
      } else if (path === 'tools/dev/team.ts') {
        targetedSpecs.add('tests/tools/team.spec.ts')
      } else if (path === 'tools/dev/hub-backup.ts') {
        targetedSpecs.add('tests/tools/hub-backup.spec.ts')
      } else if (path === 'tools/dev/window.ts' || path === 'tools/dev/company.ts') {
        targetedSpecs.add('tests/tools/dev-instance.spec.ts')
      }
      if (path === 'checks/pre-push-surfaces.ts' || path.startsWith('checks/lanes/')) {
        targetedSpecs.add('tests/repo/budget/asset-lanes.spec.ts')
      }
      continue
    }
    if (path.startsWith('probes/') && !path.endsWith('.md')) {
      stepSet.add('typecheck')
      stepSet.add('lint')
      stepSet.add('test:spec')
      targetedSpecs.add('tests/repo/structure/entry-import-graph.spec.ts')
      if (path.startsWith('probes/lib/')) relatedFiles.add(path)
      continue
    }
    if (path === '.dockerignore') {
      stepSet.add('test:spec')
      targetedSpecs.add('tests/tools/deploy-assets.spec.ts')
      continue
    }
    if (path === '.oxlintrc.json' || path === '.jscpd.json') {
      stepSet.add('lint')
      stepSet.add('dup')
      continue
    }
    if (path.startsWith('snapshots/') && path !== 'snapshots/README.md') {
      if (path.startsWith('snapshots/corpora/company-behavior-cases/')) {
        stepSet.add('test:spec')
        targetedSpecs.add('tests/tools/behavior-eval-corpus.spec.ts')
      } else if (path.startsWith('snapshots/corpora/')) {
        stepSet.add('test:spec')
        targetedSpecs.add('tests/tools/verifier-calibration.spec.ts')
      } else if (path.startsWith('snapshots/replay/')) {
        stepSet.add('test:spec')
        targetedSpecs.add('tests/session/replay-logic.spec.ts')
      } else if (path.startsWith('snapshots/visual/')) {
        stepSet.add('test:spec')
        targetedSpecs.add('tests/ui/ui-expected.spec.ts')
      }
      continue
    }
    if (path.startsWith('.github/')) {
      stepSet.add('test:spec')
      targetedSpecs.add('tests/repo/ci-en-lane-coverage.spec.ts')
      targetedSpecs.add('tests/repo/release/ci-cache-hygiene.spec.ts')
      targetedSpecs.add('tests/repo/release/setup-invocation.spec.ts')
      targetedSpecs.add('tests/repo/pack/pack-engines.spec.ts')
      targetedSpecs.add('tests/repo/structure/runtime-layout.spec.ts')
      targetedSpecs.add('tests/tools/docker-verify.spec.ts')
      targetedSpecs.add('tests/tools/sim-registry.spec.ts')
      continue
    }
    if (
      path === 'package.json'
      || path === 'pnpm-lock.yaml'
      || path === 'pnpm-workspace.yaml'
      || /^tsconfig.*\.json$/.test(path)
      || path === 'vitest.config.ts'
      || path === 'vitest.checks.config.ts'
      || path.startsWith('.githooks/')
      || path.startsWith('vendor/')
    ) {
      stepSet.add('typecheck')
      if (/^tsconfig.*\.json$/.test(path)) stepSet.add('lint')
      stepSet.add('test:spec')
      if (path === 'vitest.checks.config.ts') stepSet.add('test:checks')
      targetedSpecs.add('tests/repo')
    }
  }

  const steps = SCOPED_STEPS.filter(step => stepSet.has(step))
  return {
    docsOnly: steps.length === 0,
    steps,
    relatedFiles: [...relatedFiles],
    targetedSpecs: [...targetedSpecs],
  }
}

/**
 * `planVitestRun` 从窄测回退到单次全量 `vitest run` 的阈值（BUG-407；2026-12-24 S4 按 450 spec 3× 空闲暖机中位数 168.11s、暖机下限 92–110s 复核维持 10/20）：
 * 避免窄测冷启/展开重叠把耗时拖到单次全量之上，同时让小改动保持单次合并 `vitest related`。
 */
export const VITEST_FULL_FALLBACK_RELATED = 10
export const VITEST_FULL_FALLBACK_TARGETED = 20

export interface VitestRunPlan {
  mode: 'none' | 'targeted' | 'related' | 'merged' | 'full'
  args: string[]
}

/**
 * 将 `relatedFiles` 与展开后的 `expandedTargeted`（具体 `.spec.ts` 文件）规划为**最多一次** Vitest 调用（BUG-407）。
 *
 * 为什么：此前 `pre-push-surfaces` 分别冷启 `vitest related` 与 `vitest run`，导致多面改动时大量重叠 spec 跑两遍（实测 84.8s）。
 * 这里保证：
 * - 单侧非空 → 单次 `vitest run`（targeted）或单次 `vitest related`（related，超阈值直接回退 `vitest run`）；
 * - 两侧均非空 → 小改动合进单次 `vitest related --run --passWithNoTests ...merged`（Vitest 4 实证同时跑关联 spec 与显式 spec 且天然去重）；
 *   超阈值直接回退单次全量 `vitest run`（100% 超集、零重复；2026-12-24 实测 450 spec 空闲暖机中位数 168.11s / 下限 92–110s）。
 */
export function planVitestRun({
  existingRelated = [],
  expandedTargeted = [],
}: {
  existingRelated?: readonly string[]
  expandedTargeted?: readonly string[]
} = {}): VitestRunPlan {
  const related = [...new Set(existingRelated)]
  const targeted = [...new Set(expandedTargeted)]
  if (related.length === 0 && targeted.length === 0) return { mode: 'none', args: [] }
  if (related.length === 0) {
    if (targeted.length >= VITEST_FULL_FALLBACK_TARGETED) return { mode: 'full', args: ['run'] }
    return { mode: 'targeted', args: ['run', ...targeted] }
  }
  if (related.length >= VITEST_FULL_FALLBACK_RELATED || targeted.length >= VITEST_FULL_FALLBACK_TARGETED) {
    return { mode: 'full', args: ['run'] }
  }
  if (targeted.length === 0) {
    return { mode: 'related', args: ['related', '--run', '--passWithNoTests', ...related] }
  }
  const merged = [...new Set([...related, ...targeted])]
  return { mode: 'merged', args: ['related', '--run', '--passWithNoTests', ...merged] }
}

/** 所有在 SURFACE_RULES 里登记过的真入口面资产（去重保序；`smoke:surface --all` 与 `release --verify` 对齐源）。 */
export const SURFACE_LANE_ASSETS = [...new Set(SURFACE_RULES.flatMap(rule => rule.assets ?? []))]

/** 按名字取注册项；未登记返回 undefined（调用方据此报错，不猜）。 */
export function assetByName(name: string): AssetDefinition | undefined {
  return ASSETS.find(asset => asset.name === name)
}

// ── 探针（6 个核心只读/CDP 工具；调试面，不进自动 lane；上限由 test-census.spec 棘轮封顶）─────
export const PROBES: AssetDefinition[] = [
  defineProbe('ask-latency-probe', 'analyze'),
  defineProbe('diagnose-probe', 'analyze'),
  defineProbe('explore-evidence-probe', 'analyze'),
  defineProbe('notes-audit-probe', 'analyze'),
  defineProbe('orient-probe', 'analyze'),
  defineProbe('cdp-probe', 'browser-visual'),
]

/**
 * 冒烟 + 探针的全集（census 与盘面双向校验用）。
 */
export function allAssets(): AssetDefinition[] {
  return [...ASSETS, ...PROBES]
}

/** 资产后缀 → lane（后缀是证据类型的唯一声明；file = <name>.<suffix>.ts）。 */
export const SUFFIX_BY_NAME: Readonly<Record<string, string>> = {
  'attention-e2e': 'entry',
  'channel-matrix': 'entry',
  'client-load': 'entry',
  'company-entry': 'entry',
  'company-root-process': 'e2e',
  'delegation': 'entry',
  'entry-probe': 'entry',
  'generative': 'e2e',
  'human-loop-e2e': 'entry',
  'install-lifecycle': 'entry',
  'isolation-matrix': 'entry',
  'present-catalog': 'e2e',
  'preset': 'entry',
  'probe': 'entry',
  'behavior-eval': 'entry',
  'release': 'entry',
  'replay': 'e2e',
  'snapshot-motion': 'e2e',
  'ui-scene': 'entry',
  'workflow-contract': 'e2e',
}

export function suffixOf(name: string): string {
  const suffix = SUFFIX_BY_NAME[name]
  if (!suffix) throw new Error(`asset-lanes: ${name} 没有登记后缀（e2e|entry）`)
  return suffix
}

/**
 * `keyless-lane`（weekly sweep）的纯资产筛选函数。
 */
export function selectWeeklyAssets(
  assets: readonly AssetDefinition[] = ASSETS,
  { ci = false, withBrowser = false, filter, suffix }: {
    ci?: boolean
    withBrowser?: boolean
    filter?: string
    suffix?: string
  } = {},
): AssetDefinition[] {
  return assets
    .filter(asset => asset.lanes.includes('weekly') && (!ci || asset.ciSafe))
    .filter(asset => asset.kind === 'classic' || (withBrowser && asset.kind === 'browser'))
    .filter(asset => !filter || asset.name.includes(filter))
    .filter(asset => !suffix || suffixOf(asset.name) === suffix)
}
