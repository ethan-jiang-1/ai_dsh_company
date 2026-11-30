---
status: 已结
opened: 2026-11-30
---

# 提示词面的 Note 契约：写不变量、不写文案；维护指针不进模型

> 立卡：2026-11-30（用户点名：「和代码或者是提示词等不一致……上线就是代码或者提示词组成的智能体」）｜ 状态：已结 ｜ 毕业：做 ｜ 类型：Task ｜ 可关闭：是 ｜ 审查：agent（独立只读盲审：5 blocker 全修 + 稳定 verify）｜
>
> **结论/去向**：note — [Note](../../../notes/implemented/architecture/2026-11-30-prompt-surface-note-contract.md)

**问题与期望结果：** 本仓的产品是代码 + 提示词组成的智能体；模型只看见投影（system prompt sections + tool schemas + history）。`content/AGENTS.md` 被 `readHandbook()` 逐字拼进 section；persona 的 `prefix` 逐字进 prompt；`SKILL.md` 正文在加载时进上下文。Note 若抄这些文案，文案一改就漂，且没有检查会红；维护注释若写进 `content/` 或 `SKILL.md`，会直接污染模型可见面。期望：把“Note 写行为不变量、不写文案；维护指针只进不进模型的层”固化成规则 + 一个机械检查，并给提示词面 Note 的 `Owns` / `Pin` 写法。

**当前情况：**

- 证据：[handbook.ts](../../packages/company-pack/src/host/prompt/handbook.ts) 的 `readHandbook()` 把 `raw` 原样拼进 section；`content/AGENTS.md` 是 T0 注入；`presets/cfo/agent.cordis.yml` 的 persona 是 YAML 字符串，**YAML 注释不进模型**；`presets/*/skills/*/SKILL.md` 正文加载时进上下文。
- 好例子：[handbook-worker-family Note](../../../notes/implemented/architecture/2026-11-09-handbook-worker-family.md)（不变量 + spec pin，不抄 persona）。
- 坏例子：[round3 batch note](../../../notes/archived/bug-fix/2026-11-27-ux-ui-round3-batch-fixes.md)（逐文件施工日志 + 文案 + SHA）。
- 已有 `presets/*/agent.cordis.yml` 与 `cordis.patch.yml` 的 `# 历史决策 Note = ...` 先例（安全）。

**未决问题：** ① 检查放 `content-single-home` 还是 `company-root-carriers`？——优先 `content-single-home`（它是 content 面的 owner）；② `notes/` 引用在 `content/` 里可能是合法的“公司知识”吗？——不应；公司知识不该引用维护面；③ 旧 Note 里已抄的文案怎么处理？——存量处置卡按 `Owns`/`Pin` 回填时一并删；④ `SKILL.md` 是否也扫？——是，正文与 frontmatter 都算模型可见。

**下一步：** 把规则写进 `notes/README.md`（§四/§五）、`agent-note-definition` skill、`docs/contracts/presets.md`；扩 `content-single-home` 做“content/skills 禁 `notes/` 引用”的检查；临时树 + 真树红证；落 Note。

## 范围与排除项

- **在范围内**：
  1. `notes/README.md`：提示词面规则（写约束不写文案；维护指针不进 `content/`/`SKILL.md`；`Owns` 可写 `presets/<role>/agent.cordis.yml#persona` 或 `content/...#heading`）；
  2. `agent-note-definition` skill：第 1 步加“删掉文案还成立吗”的测试；
  3. `docs/contracts/presets.md`：persona/skill 的 Note 指针规则（YAML 注释可，content/skill 正文不可）；
  4. `checks/gates/content-single-home.mjs`：扫 `content/**` 与 `presets/*/skills/**` 的正文/frontmatter，出现 `notes/` 或 `Agent Note` 即红；
  5. 一篇 implemented Note。
- **不在范围内**：
  - 不改模型可见面的组装逻辑（host/preset）；
  - 不把 Note 注入 prompt；
  - 不改 `content/` 的业务文案；
  - 不新增门禁（并进 `content-single-home`）。

## 验收标准

- `notes/README.md` / `agent-note-definition` / `docs/contracts/presets.md` 三处规则一致，且能回答“Note 该写不变量还是文案”。
- `content-single-home` 对 `content/**` 或 `presets/*/skills/**` 里的 `notes/` 引用报红；对 `presets/*/agent.cordis.yml` 的 YAML 注释保持绿；临时树负例 + 真树红证各一条。
- `pnpm verify` / `pnpm test:checks` / `pnpm typecheck` 全绿。
- Note 的 `Owns` 指向 `docs/contracts/presets.md`（或 `content-single-home` 门禁），`Pin` 指向新检查的测试。
- 独立只读子代理盲审 PASS（0 blocker）。

## 进度

- **2026-11-30 · 立卡 + 证据**：读 `handbook.ts`、`content/AGENTS.md`、`presets/cfo/agent.cordis.yml`、
  `presets/worker/agent.cordis.yml`、`cordis.patch.yml`；[研究材料](../research/notes-governance/2026-11-30-prompt-surface.md) 落盘。

- **2026-11-30 · 规则 + 检查**：`notes/README.md`（§五提示词面）/ `agent-note-definition` / `docs/contracts/presets.md` 同步；`content-single-home` 加泄漏检查 + 2 例负例；真树红证；Note 落 [2026-11-30-prompt-surface-note-contract](../../../notes/implemented/architecture/2026-11-30-prompt-surface-note-contract.md)。

## 落地证据

- `tests/checks/gates-negative.test.mjs` 新增 2 例绿；`pnpm test:checks` 16/16；`pnpm verify` ALL PASS。
- 真树红证：`content/zz-note-leak.md` → `FAIL content-single-home: …维护指针出现在模型可见面…`；删除后 ALL PASS。
