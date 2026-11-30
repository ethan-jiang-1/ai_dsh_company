---
topic: 提示词面的 Note 契约
intent: 证明“上线的是投影不是源码”，据此定 Note 在提示词面的写法边界：写行为不变量、不抄文案；维护指针只许进不进模型的层；并为“不要在 content/ 写维护注释”提供机械检查点。
---

# 提示词面的 Note 契约

## 0. 一句话

模型只看见**投影**：system prompt sections + tool schemas + history。`content/AGENTS.md` 是逐字拼进 section 的；persona 的 `prefix` 是逐字进 prompt 的；`SKILL.md` 正文在加载时进上下文。**Note 若抄这些文案，文案一改就漂，而且没有任何检查会红。** 所以 Note 只能拥有“行为不变量”，不能拥有“文案”；维护指针只能进不进模型的层。

## 1. 投影链的证据

- DSH digest `tools-prompt-llm/00-map.md`：模型每一步看见的东西由 `ctx.systemPrompt` / `ctx.tools` / history 当场组装；system prompt sections 按 scope 过滤、按顺序拼装。
- [handbook.ts](../../../../packages/company-pack/src/host/prompt/handbook.ts)：`readHandbook()` 读 `content/AGENTS.md`（或 workspace override），把 `raw` **原样拼进** section 文本；`registerHandbook()` 把它注册成 agent 作用域 section。没有 strip、没有注释过滤。
- [presets/cfo/agent.cordis.yml](../../../../packages/company-pack/presets/cfo/agent.cordis.yml)：persona 的 `prefix` 是 YAML 字符串，**YAML 注释不进字符串**；所以 preset 文件头的 `# 历史决策 Note = ...` 是安全的维护指针，模型看不到。
- `presets/*/skills/*/SKILL.md`：skill 正文在模型加载时进上下文；它的 frontmatter description 还会进 skill 目录。**这里写维护注释 = 进模型。**

## 2. 两个真实例子

**好例子**：[handbook-worker-family Note](../../../../notes/implemented/architecture/2026-11-09-handbook-worker-family.md)

- 决定 = “按是否公司角色派生，不按 ID 白名单”——这是行为不变量；
- pin = `tests/host/prompt/handbook.spec.ts` + `tests/presets/delegation-model.spec.ts`；
- persona 文案只是实现，Note 不抄它。

**坏例子**：[round3 batch note](../../../../notes/archived/bug-fix/2026-11-27-ux-ui-round3-batch-fixes.md)

- `## 决定` 是 5 批 7 张 bug 卡的逐文件施工日志；
- 文案、类名、提交 SHA 都在里面；下一次改 persona 或样式，这些事实立刻过期；
- 它仍然是“绿”的，因为门禁只查骨架。

## 3. Note 在提示词面该写什么

| 写 | 不写 |
|---|---|
| 行为不变量：“worker family 不注入公司手册” | persona 第 3 行的原句 |
| 判据：“按 archetype 派生，不按 ID 白名单” | 当前 `NON_ROLE_PRESETS` 的数组字面量 |
| 负向保证：“不在 content/ 写维护注释，因为会进模型” | `content/AGENTS.md` 的整段文案 |
| pin：“哪条 spec 会红” | 测试输出、覆盖率数字 |
| owner 面：“`presets/cfo/agent.cordis.yml#persona`” | “CFO 的 persona 现在长这样” |

**一句话规则：Note 写约束，不写文案；文案是投影的实现，会随调优变。**

## 4. 维护指针放哪

| 层 | 模型可见？ | 可以放维护指针吗 |
|---|---|---|
| `content/**`（手册、模板、charter、product-types） | 是（T0 逐字注入；T2 按需读） | **不可以**；会污染模型可见面 |
| `presets/*/skills/**/SKILL.md` | 是（加载时进上下文） | **不可以** |
| `presets/*/agent.cordis.yml`（YAML 注释） | 否（注释不进字符串） | 可以；`worker` / `cordis.patch.yml` 已有先例 |
| `docs/**`、`notes/**`、`_backlog/**` | 否（维护面） | 可以；这是它们的本职 |
| `src/**` 代码注释 | 否 | 可以；局部不变量 + 指向 Note |

## 5. 建议的机械检查点（不新增门禁）

1. **content/skill 禁 `notes/` 引用**：扫 `packages/company-pack/content/**` 与 `presets/*/skills/**` 的正文，出现 `notes/` 路径或 `Agent Note` 即红。理由：维护元数据进了模型可见面。
   - 归属：并进 `content-single-home` 或 `company-root-carriers`（既有 owner），不新增门。
   - 红证：在 `content/AGENTS.md` 临时加一行 `notes/README.md` → 红；删 → 绿。
2. **preset YAML 注释允许**：不检查；它不进模型。
3. **Note 的 `Owns` 锚点**：提示词面的 owner 写 `presets/<role>/agent.cordis.yml#persona` 或 `packages/company-pack/content/<...>.md#<heading>`；`notes-format` 已查路径存在 + 锚点可见。
4. **提示词面 Note 的 `Pin`**：优先写静态守卫 spec（如 `tests/host/prompt/handbook.spec.ts`）或 eval 场景；写 `无 — 行为判断靠 review` 时必须在 `## 后果` 写出代价。

## 6. 边界

- 本材料不主张“所有提示词改动都要 Note”；局部文案调优、UI 微调仍豁免（README §四）。
- 本材料不主张“Note 变成 prompt 的一部分”；读者是维护 agent，不是公司角色。
- 本材料不复制 `content/AGENTS.md` 的文案；只引用它的注入机制。
