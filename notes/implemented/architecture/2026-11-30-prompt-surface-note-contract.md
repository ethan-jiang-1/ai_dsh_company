# Agent Note: 提示词面的 Note 写不变量、不写文案；维护指针不进模型

Status: implemented

> Owns: `docs/contracts/presets.md`
> Pin: `tests/checks/gates-negative.test.mjs`
> Supersedes: 无

## 问题

本仓的产品是代码 + 提示词组成的智能体，模型只看见投影：system prompt sections + tool schemas + history。
`content/AGENTS.md` 被 `readHandbook()` 原样拼进 section；persona 的 `prefix` 逐字进 prompt；`SKILL.md`
正文在加载时进上下文。Note 若抄这些文案，文案一改就漂，而且没有任何检查会红；维护注释若写进 `content/`
或 `SKILL.md`，会直接污染模型可见面。

2026-11-30 实测：相当一部分 implemented Note 直接引用 persona / 提示词；`round3` 那篇把逐文件施工日志、
类名和提交 SHA 写进 `## 决定`，下一次改 persona 或样式就过期，但它仍然全绿。

## 决定

**Note 写行为不变量，不写文案。** “worker family 不注入公司手册”是决定；“persona 第三行这么写”是收据。
文案是投影的实现，会随调优变；不变量只在决定翻案时才变。

**维护指针只进不进模型的层：**

| 层 | 模型可见？ | 维护指针 |
|---|---|---|
| `content/**`（手册、模板、charter、product-types） | 是（T0 逐字注入；T2 按需读） | **禁止** |
| `presets/*/skills/**/SKILL.md` | 是（加载时进上下文） | **禁止** |
| `presets/*/agent.cordis.yml` 的 `# 注释` | 否（注释不进字符串） | 允许 |
| `presets/*/agent.cordis.yml` 的字符串值（persona `prefix` 等） | 是（逐字进 prompt） | **禁止** |
| `docs/**`、`notes/**`、`_backlog/**` | 否（维护面） | 允许 |

**提示词面 Note 的写法：** `Owns` 写 `presets/<role>/agent.cordis.yml#persona` 或
`content/<...>.md#<heading>`；`Pin` 优先写静态守卫 spec（如 `tests/host/prompt/handbook.spec.ts`）或 eval
场景；写 `无 — 行为判断靠 review` 时必须在 `## 后果` 写出代价。

**机械检查：** `content-single-home` 扫 `content/**` 与 `presets/*/skills/**/SKILL.md` 的正文/frontmatter，
出现 `notes/` 路径或 `Agent Note` 即红；`agent.cordis.yml` 解析后只扫字符串值（persona `prefix`），注释不进字符串、不扫。归 `content-single-home`（它是 content 面的 owner），不新增门禁。

## 备选方案

**允许 `content/` 里写 `notes/` 指针，靠人判断。** 否决——`content/AGENTS.md` 逐字进 system prompt，
维护元数据会变成模型输入；实测 0 处合法引用，全部是泄漏。

**把 Note 塞进 prompt / 让公司角色读。** 否决——Note 的读者是维护 agent，不是公司角色；会同时污染
模型可见面和产品语义。

**只写规则、不加检查。** 否决——写侧规则已经在散文里存在过，失败形状照样复发；`content-single-home`
已有 content 面扫描，加一条正则成本最低。

**新增一道 `prompt-note` 门禁。** 否决——门禁 73/74；并进 `content-single-home`。

## 后果

- **得到**：提示词面的 Note 不再抄文案；`content/` 与 `SKILL.md` 不会把维护指针带进模型；`Owns` 让
  “改这个 persona 之前看哪篇 Note”可点查。
- **付出**：提示词面 Note 要能写出行为不变量（写不出说明它只是文案收据）；`content-single-home` 每次
  verify 多扫一遍 Markdown；旧 Note 里已抄的文案由存量处置轮回填时删。
- **未做**：不把 Note 注入 prompt；不改 `content/` 的业务文案；不把 YAML 注释当字符串扫（注释本就不进模型）；persona `prefix` 等字符串已扫。

## 验证

- `tests/checks/gates-negative.test.mjs` 新增两例：`content/zz-note-leak.md` 写 `notes/` → 红；
  `SKILL.md` 写 `Agent Note` → 红。
- 真树红→绿（2026-11-30）：临时放 `content/zz-note-leak.md` → `FAIL content-single-home: …维护指针出现在模型可见面…`；删除后 `verify: ALL PASS`（当轮）。
- 现有 6 个 `agent.cordis.yml` 的 `# 文案定稿：notes/...` 注释保持绿（不进模型）。
