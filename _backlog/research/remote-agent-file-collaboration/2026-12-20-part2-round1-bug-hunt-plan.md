---
topic: 远端多角色协作 Part 2（2B）第一轮找 bug 战役计划——RE-31 五武器 × RE-51 契约/三域落到本仓
intent: 把两套经典测试手册的可用方法转成本仓第一轮可实跑的 W1–W12 探针矩阵，先集中立 ≥20 张 P0/P1 独立根因缺陷卡，只报不修
---

# Part 2（2B）第一轮找 bug 计划：五武器 × 契约/投影 × 20+ P0/P1

> 状态：第一轮计划 + 实跑记录（2026-12-20）。范围 = 已落地的 2B-1..2B-4 新面 + 它们踩到的 Part 1 残余面（Hub docs / notice / duty）；2A S4-cloud 仍按 [stage2 本地收口卡](../../_archive/settled_issues/2026-12-19-remote-multi-role-collaboration-stage2.md) 与 [S4-cloud 活跃卡](../../issues/2026-12-21-s4-cloud-remote-deployment-certification.md) 的 blocked 口径不测、不认证。
>
> 方法来源（仓外）：RE-31 动态验证五武器（变异 / 差分蜕变 / PBT / Fuzzing / 特征测试）+ RE-51 契约（Tests-as-Data、双投影、三域保护、Runner 元验证）。本仓自己的政策仍以 [testing.md](../../../docs/testing.md) 为唯一家。

## 0. 读后判断：手册给本仓补什么，不补什么

- RE-31 的核心不是“再堆例证单测”，而是**先有独立 Oracle 的输入搜索**：变异拷问现有测试是否真咬、差分/蜕变绕开算不出 expected、PBT 找有人想不到的边界、Fuzzing 打 HTTP/JSON 这种解析边界、特征/Diff-F2P 守住既有行为。本仓已有 keyless spec、三层 lane、验收冒烟、9 个热区变异体（`checks/lib/hotspot-mutants.ts`）、`pnpm verify` 结构门禁；**缺的是对新 2B 面的“测试是否够狠”与“跨界组合是否对得上”**。
- RE-51 的重心是**可审的外部契约与裁判自检**：一份数据多 Runner、UI 与 State 双投影、三域物理保护、Runner 反常探针、禁自动刷绿。对应本仓：同一份 `collaboration-inbox` 状态应同时喂给 host 路由、纯派生、UTF-8 投影与 UI 静态渲染，**四层计数必须一致**；宿主写盘、client 读盘、Hub SQLite 三份真相的边界必须互相对拍。
- 本仓不能照搬的部分：外部 DSL/表格化不适用于这套 TS 协议层（原型的私有 DSL 税 > 收益）；LLM-as-Judge 不用于逻辑缺陷判定；Agent 行为/真模型档不用于这轮 2B 找 bug（keyless 优先，真浏览器只补画面/交互）。

## 1. 第一轮目标与硬规矩

1. **只找不修**：所有确认缺陷立即按 `_backlog/bugs/` 模板立卡（`status: 调查中`），不翻 `修复就绪`、不改生产代码。仅当 P0 直接阻塞后续测试车道才例外（本轮预期无）。
2. **≥20 张 P0/P1 独立根因卡**，每张必须有：一条可复跑的**红复现命令**（围栏/行内 code）、真实输出、根因代码行、同类排查、失败类。P2 只记录不凑数。
3. **一根因一卡**：同一根因的多个症状（跨 6 席/多命令）写一张卡的「同类排查」，不拆卡凑数。纯风格、推测、无运行态可观察故障的不入卡。
4. **先可复现，再谈根因**：写在卡里的根因必须有代码引用/对照实验/真运行时读数；未确认的留作假设，不称已确认。
5. **每 1–2 波收尾**跑 `pnpm verify`，确保 `backlog-liveness`、Next BUG ID 水位、md-links 全绿。

## 2. 方法 → 探针（不是考试，是能用的五把工具）

| 武器 | 本仓落地（第一轮第一优先） | 直接产出 |
|---|---|---|
| **变异 / 测试自检** | 对 2B 新守卫（`publicTitle` 泄漏过滤、跨席闸、`lastNoticeSeq` 跳过、四桶角标、`pulse_opt_in` 处理）做**靶向手改**，看现有 keyless spec 是否真红；存活=盲区，回到源码找真 bug。 | 弱断言/未覆盖分支清单（用来找真 bug，不单独立卡） |
| **差分 / 蜕变** | `encode↔decode` 通知信封往返、`render↔parse` 名片、host 计数↔UI 派生↔Hub SQLite 计数三方对拍、单机/多节点两态对拍、修改前/后投影对拍。 | 越层/往返不一致的根因 |
| **PBT / 生成器** | 随机生成 7 类 notice payload、`CollaborationInboxSnapshot`（含重复、满 50 条、非法项）、role/title/slug 字符串；断言 capRecent 后置、去重幂等、bound、合法 slug 不逃出 `.dsh-company/`。 | 边界/注入/上限缺口 |
| **Fuzzing** | 畸形 HTTP body/JSON/`enabled` 类型/超限 chunk；`dsh-notice:v1:` 前缀畸形信封；`--slug=` 空格/路径；巨大正文（2MB 级）。 | 解析分裂/DoS/静默丢数据 |
| **特征 / 回归** | 单机 DOM 与既有 `request_signoff` 路径保持；Part 1 既有行为（409、删除、owner-answer 重放、dutySession 语义）在 Part 2 新代码下是否被破坏；**三臂**（原红→修绿不属本轮，只做红） | 回归与二义性 |
| **分诊工厂** | 每条入卡先要最小 PoC + 真实输出；按根因去重、按“用户可见损失 > 越权 > 噪音”定级；满 20 张后按根因聚类成修复批次（交付表，不修）。 | P0/P1 缺陷卡 + 批次建议 |

## 3. 第一轮 W1–W12 探针矩阵（`待跑` → 实跑回填）

| 波 | 被测面 | 探针示例（不是全部） | 红判据 / 产出 |
|---|---|---|---|
| **W1** | 纯协议层：`collaboration-inbox.ts`、`role-interface-card.ts`、`collaboration-pulse.ts` | 7 类 notice 往返；title 里换行/emoji/Markdown；100/101 条；非法 v/字段；capRecent 幂等；**inbox 文件 2MB 级 → 前端读取上限** | 往返丢字段、越界保留、解析后与渲染不一致、半截读静默清空四桶 |
| **W2** | 收件箱存储与序号：`collaboration-inbox-store.ts` | 去重键撞车、时间顺序、`lastNoticeSeq` 单调、文件损坏、Hub DB/序号复位后旧 seq 的后果、50 条上限 | 重复/丢失条目、序号回退导致全部通知被跳 |
| **W3** | `notice-router.ts` 状态机 | 六子类型逐一 + 未知/畸形；重复投递；`owner-answer` 冷会话；signoff-receipt 伪造/错位；suggestion 写 record 失败重试；`seq` 乱序 | 误唤醒/丢信/误标 decided |
| **W4** | 2B-1 名片与席位闸：`cultivation.ts`、`commandShare`、`syncRoleInterfaceCard` | 6 席 × 公开/未公开/已撤回/归档/其他席；损坏/缺失 collaboration.json；单机 vs 的多节点；remote 席不可 enact/adopt/reject/verify/revoke/share；`interface.md` 读回 | 未勾选泄漏、计数不符、闸漏、单机回归 |
| **W5** | 2B-2 四桶：`deriveFourBuckets` + `company-hq.tsx` + `inline-coaching-overlay` | 四桶/角标/pending 计数；**attention 的 escalation/completion**；同 dutySessionId 多待答；`seenDuty` 去重；空跳转；单机 DOM；错误/大文件时的空态 | 该显示的不显示、角标少算/多算、跨桶重复 |
| **W6** | 2B-3 签字：`signoff-tool.ts`、`deliverables-command.ts`、`signoff.ts`、Hub docs | `--slug` 空格/大小写/`../`；同交付多请求；无 slug 的匹配；读最近 user/message 的旧 slug；duty 会话；收据回发/接收；双根同步 | 签错文件/签错请求/覆盖前序/回执丢 |
| **W7** | 2B-4 脉搏：`hub-server.ts`、`hub-store.ts`、`hub-pulse-sync.ts`、settings 命令、UI | 404→200→403→404 矩阵；未注册/非法角色；旧库迁列；自愿开关失败/超时/卡死；状态文件 vs 本地 config；WHITELIST；刷新间隔 | 越权读、默认开、失败后状态分叉、永久 pending |
| **W8** | Hub docs 回归（Part 1 W3）：`hub-docs.ts` | `deleted:true` 传播与复活；409 后本地编辑；双根 mtime 赢家；空文件；超 2MB；symlink | 删除后复活、409 静默覆盖、双根复写 |
| **W9** | Duty/owner-answer/冷唤醒（Part 1 W4–W5）：`hub-duty.ts`、`duty-host.ts` | owner-answer 冷会话丢信；重启重放；`lastNoticeSeq` 与 cursor；多 consult 同 dutySessionId；cancel；重启 claimed；租约 10m vs 30m | 丢答/重放/错线程 |
| **W10** | 隔离与路径（Part 1 W6） | 跨席 suggest 的 prompt injection；`kb/<role>/interface.md` 归属；未公开标题/正文是否入共享盘；symlink/绝对路径 | 私有正文/未勾选标题泄漏 |
| **W11** | UI/UX 真浏览器补齐（按成本后置） | 4 桶按钮、键盘 Enter、窄屏、中英、刷新后的状态；console/pageerror；SSE 断连 | 只做静态/关键路径，不重复已有 ui-scene 金样 |
| **W12** | 回归/差分收口 | 单机旧行为、全量 `pnpm verify`、必要时 `pnpm test`、把存活变异体→真 bug | 批次表、去重复核、最终报告 |

## 4. 第一轮执行顺序与预算

1. **先 W1–W3 纯逻辑 + 存储**（秒级、无进程）：把往返/上限/序号边界扫一遍。
2. **W4–W7 新面**（host 命令 + Hub 真存储 + 静态 UI）：每条结论都尽量用「真 `HubStore` + 真 command + 真文件」复现。
3. **W8–W10 旧面残余**：Part 1 矩阵里 `待测` 的 W3/W5 等，在 Part 2 新代码下重验；只收真问题。
4. **W11 视预算**；W12 收口：去重 → 聚类 → `pnpm verify` → 交报告。

## 5. 定级口径（本轮）

- **P0**：阻断后续测试车道 / 直接导致测试环境不可信（本轮不做例外修复，除非用户另行放行）。
- **P1**：用户可见的数据丢失/错投、越权读、隐私泄漏、真实工作流走不通、状态不可恢复、默认开/静默失效。
- **P2**：有替代路径、影响范围小的边界/文案/显示问题。**只有 P0/P1 计入 20+ 目标**。
- 所有实跑后确认的卡写进 `_backlog/bugs/`（`Next BUG ID` 从 773 起），最终按根因聚类给出批次表。

## 6. 本轮实跑记录（2026-12-20）

**结果：入账 21 张 P1 + 3 张 P2 缺陷卡（BUG-773..796，均在 `_backlog/bugs/`，状态 `调查中`，未修）**；`pnpm verify` 通过；21 张 P1 卡的 `## 复现` 命令均已回放跑通（P2 卡同法验证）。无 P0。

- **已跑（W1/W2/W3/W4/W5/W6/W7/W8/W9 的 2B 新面 + 相邻 Part 1 残余）**：纯协议 3,000+ 随机样例往返（无失败）；7 类 notice 信封；snapshot 派生/上限；真 `HubStore` + 真 HTTP server + 真 `startHubDocsBridge` 的并发/删除/超限；真 command handler（cultivation / deliverables / settings）；真 `startOwnerAnswerRelay` 事件序列；inbox/pulse 文件大小与读取阈值。
- **未跑（本轮未宣称）**：W11 真浏览器交互走查、六席 Docker 真容器、真模型认证档、2A S4-cloud（仍 blocked）。
- **本轮没打穿但记下**：`setCompanyPulseOptIn` 的 enable 读 config→await→写回与并发 seat sync 的覆盖窗口（类似 BUG-784 的另一面，未单独立卡）；`deriveFourBuckets` 对空 `jumpTo` 的过滤；`outboundBySeat` 每席只保留最后一条 suggestion（UI 可见性，低影响）；`parseCollaborationPulse`/死字段等。

### 根因聚类与建议修复顺序（只给批次，不修）

| 组 | 卡 | 共同根因 | 建议顺序 |
|---|---|---|---|
| A · Hub docs bridge 协议 | [BUG-773](../../_archive/fixed_bugs/BUG-773-hub-docs-deleted-doc-resurrected-by-owner-bridge.md)、[BUG-774](../../_archive/fixed_bugs/BUG-774-hub-docs-409-silently-overwrites-local-edit.md)、[BUG-789](../../_archive/fixed_bugs/BUG-789-one-oversized-shared-doc-blocks-all-hub-docs-sync.md) | `syncOnce` 无 tombstone/冲突裁决/逐文件失败隔离：拉起整轮失败或静默覆盖删除 | 1 |
| B · 通知投递与水位 | [BUG-777](../../_archive/fixed_bugs/BUG-777-last-notice-seq-stale-after-hub-seq-epoch-change.md)、[BUG-778](../../_archive/fixed_bugs/BUG-778-owner-answer-lost-when-requester-session-offline.md)、[BUG-791](../../_archive/fixed_bugs/BUG-791-critical-hub-notices-lost-on-transient-failure-no-retry-outbox.md)、[BUG-793](../../_archive/fixed_bugs/BUG-793-corrupt-inbox-resets-notice-seq-and-replays-owner-answers.md) | `lastNoticeSeq` 是无纪元的水位；`owner-answer` 无持久待投递；关键通知无 outbox/重试 | 2 |
| C · 四桶/inbox 模型 | [BUG-775](../../_archive/fixed_bugs/BUG-775-multi-node-four-buckets-drop-escalation-attention.md)、[BUG-776](../../_archive/fixed_bugs/BUG-776-collaboration-inbox-over-2mib-clears-all-four-buckets.md)、[BUG-779](../../_archive/fixed_bugs/BUG-779-duty-session-id-shared-collapses-consult-rows.md)、[BUG-788](../../_archive/fixed_bugs/BUG-788-relay-owner-answer-never-updates-needs-owner-inbox.md) | `dutySessionId` 被当 consult 主键、四桶 kind 白名单、按条数不按字节的 inbox 上限、relay 缺 inbox 更新 | 3 |
| D · 签字请求生命周期 | [BUG-780](../../_archive/fixed_bugs/BUG-780-signoff-request-matching-takes-first-same-slug.md)、[BUG-781](../../_archive/fixed_bugs/BUG-781-outbound-signoff-request-not-tracked-receipt-discarded.md)、[BUG-782](../../_archive/fixed_bugs/BUG-782-request-signoff-bypasses-corrupt-seat-table-gate.md) | 无 outbound key/requestId、requester 无 outbound 容器、公共 seat gate 放在子命令后 | 4 |
| E · 脉搏自愿状态机 | [BUG-783](../../_archive/fixed_bugs/BUG-783-pulse-refresh-timeout-overridden-unbounded-stacked-fetches.md)、[BUG-784](../../_archive/fixed_bugs/BUG-784-pulse-inflight-refresh-reenables-after-optout.md)、[BUG-785](../../_archive/fixed_bugs/BUG-785-node-entry-seed-merge-drops-pulse-opt-in.md)、[BUG-786](../../_archive/fixed_bugs/BUG-786-pulse-opt-in-result-contradicts-written-config.md)、[BUG-787](../../_archive/fixed_bugs/BUG-787-pulse-optout-hub-failure-leaves-hub-optin-enabled.md)、[BUG-790](../../_archive/fixed_bugs/BUG-790-pulse-snapshot-stays-enabled-after-hub-403-404.md) | 本地 config / pulse 文件 / Hub `pulse_opt_in` 三份状态无事务、无 generation、无超时/失败降级；seed merge 不保留新字段 | 5 |
| F · 名片回填 | [BUG-792](../../_archive/fixed_bugs/BUG-792-interface-card-not-backfilled-for-pre-existing-adopted-rules.md) | `interface.md` 只在 4 个命令成功路径生成，无启动/迁移回填 | 6 |

> （历史阶段记录；2026-12-20 用户授权后 24 张全部修复并归档，见 §7。）

## 7. 修复计划与结果（2026-12-20，用户授权全部修复）

用户 2026-12-20 明确指令：审计 root cause、计划并修复全部 `BUG-773..796`（静默自主推进）。以下按根因分 6 组、顺序 A→F，均保留红→绿回归，不改 vendor。

| 批次 | 卡 | 共同根因 / 修法摘要 | 证据提交 |
|---|---|---|---|
| A · Hub docs bridge | 773、774、789、796 | `syncOnce` 无 tombstone、冲突裁决与逐文件失败隔离；改删除投影、409 保留本地、按文件隔离、检查 `writeTextInside` | `cfe3eefd` |
| B · 名片回填 | 792 | 启动/迁移既有 adopted 记录无 `interface.md`；`registerCultivation` 启动幂等回填 | `baedfb33` |
| C · inbox/通知/签字/脉搏 | 775、776、777、778、779、780、781、782、783、784、785、786、787、788、790、791、793、794、795 | 见 [2B 可靠性 Note](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md) 的 1–6 条：ID 去重、持久待投递、consultId、inbox 有界、requestId/outbound、脉搏状态机、seed merge | `4d41d8bc` |

- 复审闭环补提交：`26448786`（779 去重细化）→ `30c1004c`（5 blockers）→ `ce249fb5`（2 blockers）→ `a34ec61f`（Hub instance epoch）→ `ce7f3634` / `4e83e893`（missing-state + lint）。
- 实跑：`pnpm typecheck`、`pnpm lint`、`pnpm test` 与 `pnpm verify`（见收尾回执）。
- 盲审：agent 独立盲审 `blind-review-2b-fixes`，4 轮 blocker 5→2→1→0，最终 `BLOCKERS 0`（2026-12-20）；结论写入各卡 `审查：` 与 Note。
- 所有卡最终归档至 `_backlog/_archive/fixed_bugs/`；卡内 `## 修复证据` 给出同一条命令的红/绿、改动面与提交。
