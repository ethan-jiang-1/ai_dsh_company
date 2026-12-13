# bugs/ · 这次不修的缺陷

当场修掉的不建卡——**仅限非材料性**（判据唯一家 = [章程](../README.md)「缺陷的通道」；材料性修复要请示授权并报留痕）。建卡表示发现时决定这次不修。一文件一张 `BUG-<NNN>-<slug>.md`，新卡与索引行同次新增。同一轮有多张卡（哪怕两张），先按根因聚类并写批次计划（组 / 卡 / 共同根因 / 顺序 / 证据）再逐卡修——逐症状打补丁会把同一根因修三遍；**批次是本轮选择一起修的子集，不是所有活跃卡**。**修复流程 = [诊断与修复缺陷](../methods/bug-fix.md)**；本文件管编号、清单、模板与流水，不重复方法正文。

**下一个缺陷号**：Next BUG ID = 716；已分配 BUG-001..715。本目录、[已修缺陷](../_archive/fixed_bugs/README.md)、[待修缺陷](../_archive/suspended_bugs/README.md) 与 L1 [冷账](../_archive/ledger.json) `watermark.maxPrunedBugId` 一起算，取最大号加一（单调不复用已剪枝旧号）；编号在本文件维护并由 `backlog-liveness` 自动校对水位，Agent 直接读本行即可，无需打开 `ledger.json`。

修好 `git mv` 到 [fixed_bugs](../_archive/fixed_bugs/README.md)，查明未修到 [suspended_bugs](../_archive/suspended_bugs/README.md)；挂起不是修好。保留文件名与讨论正文，frontmatter 的 `status` 分别改成 `已修` / `待修`，状态行补修复或未修原因，卡顶补 `留痕：` 行，修相对链接并更新两边清单。 **已修卡还必须有 `## 修复证据`（改动面 / 红 / 绿 / 提交）；只翻状态 + `git mv`、仓库一行没变 = `fix-evidence` 门禁红（判据 = [章程](../README.md)「缺陷的通道」）。**

## 活跃清单

| 缺陷卡 | 严重级 | 状态 | 一句话 |
|---|---|---|---|
| [BUG-681](BUG-681-org-roster-paren-heading-table-regression.md) | P1 | 修复就绪 | `org.md` 编制解析器在列表括号空缺、标题派生语境及多列数值表时回归误激活空缺席位 |
| [BUG-682](BUG-682-verdict-hash-fix-eats-comment-close.md) | P1 | 修复就绪 | `quality_loop_verdict_hash`（`fix`）遇到紧贴 `-->` 的占位符时吞掉闭合标记并损坏判决文件 |
| [BUG-683](BUG-683-handbook-boot-workspace-override-cross-leak.md) | P1 | 修复就绪 | `handbook.ts` 启动期缓存 `overrides/AGENTS.md` 导致切盘泄漏启动盘覆盖并忽略目标盘覆盖 |
| [BUG-684](BUG-684-cultivation-context-forked-root-misclassified.md) | P1 | 修复就绪 | 分叉根会话被 `projectContextSessions` 误标为子代理导致宿主 `readSessionContext` 必报错拒读 |
| [BUG-685](BUG-685-command-startup-subdir-bypasses-block.md) | P1 | 修复就绪 | `command-workspace` 与 `startup-workspace` 未上溯盘根导致子目录绕过 `v99` 停写与策略分裂 |
| [BUG-686](BUG-686-cultivation-no-boot-workspace-write-bypass.md) | P1 | 修复就绪 | `cultivation` 无启动盘分支缺盘根校验可在空白目录及 `v99` 子目录落盘写记录 |
| [BUG-687](BUG-687-secondary-catalog-watch-bypass-v99-write-block.md) | P1 | 修复就绪 | `ensureSecondaryWorkspaceCatalog` 与 `StartupOptionsWatch.sync` 未查 `targetWorkspaceWriteBlockReason` 写入 `v99` 盘 |
| [BUG-688](BUG-688-compliance-guard-path-param-shadowing-bypass.md) | P0 | 修复就绪 | `compliance-guards` 取 `record.path ?? record.file_path`，开放参数根传冗余 `path` 可彻底绕过三道写入守卫 |
| [BUG-689](BUG-689-workspace-fence-omits-present-and-widens-anchor.md) | P1 | 修复就绪 | `workspace-fence-rules` 遗漏 `present` 工具且子目录父级 `.dsh-company` 放宽锚点允许越界呈递跨盘文件 |
| [BUG-690](BUG-690-archive-fallback-forked-exclude-and-unpin-loss.md) | P1 | 修复就绪 | `session-archive-fallback` 排除分叉根会话作为回落目标且撤销非当前置顶会话归档时丢 pin |
| [BUG-691](BUG-691-subagent-selection-cultivate-fails-ownership.md) | P1 | 修复就绪 | 右栏子代理回复划选触发「培养 `<角色>`」时直传子 `sessionId` 导致提交被 `session/subagent-ownership` 拒绝 |
| [BUG-692](BUG-692-long-selection-cultivate-modal-unsubmittable.md) | P1 | 修复就绪 | 长文本划选超过 2000 字符打开只读无裁剪浮层导致「立即立规矩」与「记入收件箱」均无法提交 |
| [BUG-693](BUG-693-selection-cultivate-triggers-on-user-messages.md) | P1 | 修复就绪 | `company-cultivate-selection` 未排除用户自身消息气泡，划选人类提问同样弹出「培养 `<角色>`」 |
| [BUG-694](BUG-694-fence-anchor-falls-back-to-arbitrary-session-cwd.md) | P0 | 修复就绪 | 公司会话以 home/仓库根为 cwd 时围栏锚点回退任意目录，可读凭据/改仓库 |
| [BUG-695](BUG-695-agents-md-user-instructions-are-model-writable-self-injection.md) | P0 | 修复就绪 | 角色可写 `AGENTS.md`/`CLAUDE.md` 被 `agent-instructions` 自注入并持久生效 |
| [BUG-696](BUG-696-handbook-overrides-agents-md-model-writable-cross-role-injection.md) | P0 | 修复就绪 | 角色可写 `.dsh-company/overrides/AGENTS.md` 被 handbook 跨角色注入 |
| [BUG-697](BUG-697-startup-json-model-writable-widens-wiki-read-root.md) | P1 | 修复就绪 | 角色可写 `startup.json` 放宽 wiki 读根，可跨公司盘读 `.dsh-company` |
| [BUG-698](BUG-698-forged-deliverables-index-accepted-as-presented-authority.md) | P1 | 修复就绪 | 伪造 `deliverables-index.json` 的 `presented` 状态被 UI 采信 |
| [BUG-699](BUG-699-roster-guard-fails-open-outside-company-root.md) | P1 | 修复就绪 | 盘外会话找不到 org.md 时编制守卫回退默认 5 席 |
| [BUG-700](BUG-700-ceo-generic-delegation-tool-subagent-research-bypasses-impersonation-guard.md) | P1 | 修复就绪 | CEO 的 `subagent_research` 与具名工具绕过冒名守卫（真起子代理） |
| [BUG-701](BUG-701-ghostwriting-owner-map-misses-ceo-cmo-and-review-drafts.md) | P1 | 修复就绪 | 代笔 owner 表漏 `ceo.md`/`cmo.md`/`<role>-review.md` |
| [BUG-702](BUG-702-present-gate-skips-all-checks-when-drafts-dir-is-empty.md) | P1 | 修复就绪 | `present` 闸门在 `drafts/` 为空时跳过全部校验 |
| [BUG-703](BUG-703-present-gate-dedupes-multi-file-by-slug-only.md) | P1 | 修复就绪 | `present` 多文件按 slug 去重，同 slug 红件漏检 |
| [BUG-704](BUG-704-manual-deliverables-audit-false-overridden-by-model-present.md) | P1 | 修复就绪 | 人工 `/deliverables audit false` 被模型 present 抹平 |
| [BUG-705](BUG-705-verdict-hash-duplicate-body-sha256-tokens-disagree-with-audit.md) | P1 | 修复就绪 | verdict 重复 `body-sha256` 时 fix/check 与审计结论相反 |
| [BUG-706](BUG-706-presented-event-anchor-hijacked-by-self-made-dsh-company-in-subdir.md) | P1 | 修复就绪 | 子目录自造 `.dsh-company` 劫持 presented 事件锚点 |
| [BUG-707](BUG-707-presented-slug-endorsement-leaks-across-directories.md) | P1 | 修复就绪 | presented 的 slug 背书跨目录泄漏，未呈递成品被盖章 |
| [BUG-708](BUG-708-legacy-method-migration-follows-symlink-outside-method-root.md) | P1 | 修复就绪 | 旧方法层迁移跟随 symlink，写到方法根之外 |
| [BUG-709](BUG-709-cultivation-slug-grammar-mismatch-produces-unloadable-method.md) | P1 | 修复就绪 | `SLUG_RE` 产出 loader 不认的 SKILL.md，adopt 成功但分身加载不到 |
| [BUG-710](BUG-710-cultivation-duplicate-status-frontmatter-reject-and-double-adopt.md) | P1 | 修复就绪 | frontmatter 重复 `status`：reject 无效、同一记录可采纳两次 |
| [BUG-711](BUG-711-cultivation-archive-hides-adopted-method-from-check-revoke-verify.md) | P1 | 修复就绪 | archive 移走生效 adopted 记录，撤回/验证/面板闭环断裂 |
| [BUG-712](BUG-712-cultivation-check-only-current-role-and-silently-ignores-role-flag.md) | P1 | 修复就绪 | `/cultivation check` 只核当前角色并静默吞 `--role` |
| [BUG-713](BUG-713-language-policy-names-meta-fields-in-chinese-and-gates-skip.md) | P1 | 修复就绪 | 语言 policy 把 meta 机器字段举例成中文，照做后 req/delivery/present 闸门跳过 |
| [BUG-714](BUG-714-present-gate-deny-language-mixing-and-host-path-leak.md) | P1 | 修复就绪 | present 闸门 deny 回执中英混排且回显主机绝对路径 |
| [BUG-715](BUG-715-tool-receipts-ignore-company-language.md) | P1 | 修复就绪 | propose/verdict-hash/subagent-retry 工具回执不随公司语言 |

> 本页仅登记活跃缺陷卡、单调编号水位与建卡模板（受 `doc-budget` 活跃索引上限约束）；已修与撤回缺陷清单见 [`_archive/fixed_bugs/`](../_archive/fixed_bugs/README.md)，挂起缺陷见 [`_archive/suspended_bugs/`](../_archive/suspended_bugs/README.md)，历史批次记录与已剪枝 L2 原文按需运行 `pnpm backlog:history -- BUG-NNN`。

## frontmatter 与模板

第一行 `---`，字段按 `status` / `severity` / `opened` 顺序。活跃状态 = `调查中`（原 `活跃`，2026-10-12 改名——与「活跃清单」撞词）/ `修复就绪` / `修复已落地` / `等人拍板`，出口值 `已修`/`待修`；翻转法与修复授权边界唯一家 = 章程「双轨状态生命周期」「缺陷的通道」。严重级为 `P0` 阻断 / `P1` 重要 / `P2` 次要——哪个级别走哪条通道见章程（severity 的消费者）。迁档时仅改 `status`，其余字段保留，状态行补 `审查：agent｜用户｜跳过 — 理由`。

```markdown
---
status: 调查中
severity: P1
opened: YYYY-MM-DD
---

# BUG-<NNN>：<一句话标题>

> 严重级别：P1（重要）｜发现：YYYY-MM-DD｜状态：调查中
>
> **留痕**：（归档时写三选一：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`；判据 = 章程「缺陷的通道」的材料性）

## 症状
可观察的偏差、触发条件与影响面（host / client / preset / content / composition / tooling / release / vendor / environment）。

## 运行面
本缺陷落在哪个 DSH 面；这决定复现命令与证据档。面不明 = 还没到 `修复就绪`。

## 复现
最小、确定、可复跑的一条命令（**放进围栏或行内 code**；裸行不算）；修复前必须真红。贴命令与关键输出（脱敏）。

## 根因与证据
假设（可多条）→ 确认证据（会话日志 / `--dump-config` / bundle / git 历史 / 对照实验 / 真挂载）。未确认的假设留在卡上，不写成事实；翻 `修复就绪` 前必须已确认。

## 失败类与同类排查
本缺陷代表哪类失败（见 [failure classes](../../tests/failure-classes.md)）；同类调用点/载体扫了什么、结论是什么；不扫写理由。

## 修复方案与范围
根因修法（不是症状补丁）、改动面、明确不改的面、vendor 边界、材料性判断与留痕建议。

## 已修判定
修成什么算修好；可点名验证搭载的工作（其验证随那次运行给出真实答案才动）。翻转到 `修复就绪` 前必须写好——该翻转即门票且授权（限 P1/P2 修复型；排除项见[章程](../README.md)「缺陷的通道」，此处不列）。`修复就绪`/`修复已落地` 缺这一节 = `pnpm verify` 红（门禁查形状，不查判据写得对不对）。

## 修复证据
（`status: 已修` 且 `opened` ≥ 2026-11-14 必填；缺一即 `pnpm verify` 红——判据唯一家 = [章程](../README.md)「缺陷的通道」）

- 改动面：`path/to/changed`（存在，或在证据提交里被删除/重命名；不落在 `_backlog/`、`notes/`、`vendor/`）
- 红：还原什么 → 哪条断言红（实跑过的命令与结果；命令须可解析且非空操作：pnpm 脚本在 package.json、npx bin 在本地、路径存在；`sh -c`/`git` 不算）
- 绿：接回什么 → 哪条断言绿（同一命令）
- 提交：commit <sha>（红→绿所在提交；门禁对账：该提交必须真改到改动面）
```

`2026-11-15` 前的卡沿用旧节名（`根因（假设）` / `暴露的失败类` / `修复关联`），不追改；新卡按本模板。旧卡若要从 `调查中` 翻 `修复就绪`，先按新节名补齐——旧节名只在归档历史里保留。

## 本轮修复交接（2026-12-14，35 卡）

授权 = 用户 2026-12-14 显式指令「修完全部 bug」；P0/材料性卡不再逐卡请示，状态行记同一授权。批次 = 本页全部活跃卡，按根因分 9 组；每卡仍是合同（`## 已修判定` 与 `## 修复证据` 各自成立）。

| 组 | 卡 | 共同根因 | 修法（唯一事实源） | 顺序 |
|---|---|---|---|---|
| A | 683 / 685 / 686 / 687 / 689 / 694 / 699 / 706 | 会话 cwd、启动盘与任意祖先 `.dsh-company` 被当公司盘根；派生写入未过停写闸 | `host/workspace/session-company-root.ts` 唯一解析原语 + 消费点收敛（Note N1） | 1 |
| B | 695 / 696 / 697 / 698 | 围栏只判界内外，未建模界内 host/人所有文件 | host-owned 写拒绝表 + 派生读面对账（Note N2） | 1 |
| C | 681 / 688 / 700 / 701 | 守卫按字面工具名/单字段/不完整 owner 表 | `compliance-guards.ts` 判据单源 + parity（Note N3） | 2 |
| D | 702 / 703 / 704 / 707 | 闸门豁免过宽、去重键不唯一、人工 false 可被覆盖、slug 背书不绑目录 | `prd-gate.ts` + `presented-ledger.ts`（Note N4） | 3 |
| E | 682 / 705 | verdict 头注释单 token 匹配 + 双解析器 | `lib/docs/verdict-hash.ts` 单一解析，审计复用 | 3 |
| F | 708 / 709 / 710 / 711 / 712 | 培养记录读写模型不一致；archive 移走生效记录 | storage/record/command 单模型（Note N5） | 4 |
| G1 | 684 / 690 | `parentId !== undefined` 当 subagent；撤销时间戳覆盖不全 | client origin 判据 + 时间戳覆盖 | 4 |
| G2 | 691 / 692 / 693 | 划选命令未归并 Lead、无长度上限、作用域未锚定助手正文 | `register-s4-ux` + overlay + selection action | 4 |
| H | 713 / 714 / 715 | 语言 policy 教中文机器字段；闸门/工具回执无语言通道 | policy 示例 + `prd-gate` 语言 + 三工具本地化（Note N6） | 5 |

证据约定：每卡 `## 修复证据` 的红/绿=同一条 `pnpm test <本组 spec>`；fix commit 先落，归档 commit 后落。

## 修复批次模板（多卡同轮）

批次 = 本轮选择一起修的子集，不是所有活跃卡。先写这张表，再逐卡修；修复进行中可在本页「活跃清单」下暂记本轮交接，全批结案迁入归档池后随卡移出本页（不长期累积历史流水），本表只是模板，卡仍是每 bug 的合同。

| 组 | 卡 | 共同根因（证据） | 修法（唯一事实源） | 顺序 | 证据 |
|---|---|---|---|---|---|
| A | BUG-… / BUG-… | … | … | 1 | 同一命令 / commit … |

一个组一个根因；一张卡只进一个组；组内一提交可服务多卡，但每卡的 `## 已修判定` 与 `## 修复证据` 必须各自成立。**一个共享机制决定一篇批次 Note（多机制可伞 Note 分节）；独立机械修复用 commit。**
