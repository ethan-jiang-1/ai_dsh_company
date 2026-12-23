---
topic: 第四轮全仓找 bug 战役计划——dsh-v0.3.0-rc.4 合并接缝 × 首提质量体系 × RE-31/RE-51 动态武器
intent: 消化 RE-31 动态验证五重武器与 RE-51 契约/DSL 手册后，对 2026-12-22 的 HEAD（第三轮 29 张修复 + rc.4 合并 + quality 落地之后）排 W1–W12 探针矩阵并记实跑结论；目标 ≥20 张 P0/P1 独立根因缺陷卡，只报不修
---

# 第四轮找 bug 计划：合并接缝 × 首提质量体系 × 双投影对拍（2026-12-22）

> 状态：第四轮计划 + 实跑记录。前三轮（`BUG-773..796` 24 张；`BUG-868..896` 28 张；`BUG-897..925` 29 张）全部已修并归档。本轮看的是**修复之后又发生了什么**的 HEAD（`1b04a011`）。
>
> 方法来源（仓外）：`20-deliverables-classics-dynamic/re-31-dynamic-verification-weapons`（变异 / 差分蜕变 / PBT / Fuzzing / 特征测试 + 分诊工厂 + 反博弈）与 `20-deliverables-classics-craft/re-51-tests-as-data-and-constrained-dsls`（契约数据、双投影、三域保护、Runner 元验证、多 Runner）。本仓政策唯一家仍是 [docs/testing.md](../../../../docs/testing.md)。

## 0. 读后判断：两套手册给这一轮的五条可操作结论

1. **同一份数据要有两个独立投影，才能免费获得 Oracle（RE-51 ch.03 / RE-31 ch.02）**。本仓最强的高产根因一直是「host 计数 ↔ client 派生」「摘要 ↔ 列表」「`hasMore` ↔ 分页截断」这类投影分裂；本轮继续拿它当主武器，并把它应用到**新合并进来的代码**上。
2. **覆盖率是谎言，要考的是裁判（RE-31 ch.01）。** 第三轮把 29 个守卫修到 `pnpm test` 4574 全绿；本轮不重数覆盖率，而是**变异新守卫**：手改（或用内存负控）本轮新加的 `R1 for-of`、`R5 no-raw-credentials`、`hasMore` 边界、新 terminal 状态枚举与 `first-shot` 不变量，看 spec 是否真红；存活变异 = 盲区 → 回源码找真缺陷。
3. **超大重构不是只该「跑一下测试」，应做特征化差分（RE-31 ch.05）。** `479ffe6e` 把 origin/master 的 dsh-v0.3.0-rc.4 同步合进当前分支（649 文件 / +49.6k 行），又叠了 `6d18e51c` 首提质量体系。合并冲突只报了 4 个文件，**自动合并悄悄丢掉的语义**与 rc.4 的契约变化没人验过——这是本轮最「没数」的区域（L1）。
4. **状态机 + PBT 打纯函数（RE-31 ch.03）。** `company-session-pulse`、`hub-store` 的消息状态机、`attention merge`、`collaboration-inbox` 的桶派生都是纯函数/内存 store：给随机事件序列断言不变量（终态必进、id 不重、seq 单调、去重幂等、计数 == 列表长度）。
5. **分诊工厂硬证准入（RE-31 ch.06）。** 每条入卡必须有可复跑红 + 真实输出 + 根因行 + 同类排查；不实跑不入卡；未确认只列候选。**只报不修**，本轮不动任何生产代码。

**不能照搬**：外部 DSL / 审批快照对 TS 协议层仍是负资产；LLM-as-Judge 不用于逻辑判定；真浏览器/真模型只作发现雷达不进主战场；`vendor/dsh/` 零字节只读。

## 1. 本轮目标与硬规矩

1. **只找不修**：确认缺陷按 `_backlog/bugs/` 模板立卡（`status: 调查中`），不翻 `修复就绪`、不改生产代码（`src/` / `tests/` / `checks/` / `tools/` / `docs/`）。
2. **≥20 张 P0/P1 独立根因卡**：每张有可复跑红复现（围栏/行内 code）、真实输出、根因代码行、同类排查、失败类。P2 只记录不凑数。
3. **一根因一卡**：同根因多症状写进「同类排查」，不拆卡。
4. **先可复现再谈根因**：根因必须有代码引用/对照实验/真运行时读数；未确认的留作假设。
5. **不重复上轮**：先查 `_backlog/_archive/fixed_bugs/`（L0 热池 60 张）与 `pnpm backlog:history -- <BUG 号/路径>`（L1/L2 冷账），同一根因不得重复入账。
6. **收尾**跑 `pnpm verify`，确保 `backlog-liveness`、Next BUG ID 水位、md-links 全绿。

## 2. 本轮事实基线：第三轮之后，代码变了什么

| 变更 | 日期 | 为什么进本轮射程 |
|---|---|---|
| `6d18e51c` feat(quality) 首提质量体系 | 12-21 18:12 | 全新 `company-static-audit` R1 for-of / R5 credentials 规则、`escape-ledger` structuralDebtTop、`first-shot-invariants.spec.ts`、safe-file/bootstrap/hub-server/hub-store/collaboration-inbox 都改了——**从未被 hunt 过** |
| `479ffe6e` merge origin/master（dsh-v0.3.0-rc.4） | 12-21 22:32 | 649 文件 / +49.6k 行 / 4 个冲突（package.json、pnpm-lock、2 个 _backlog）；自动合并语义、rc.4 契约变化、依赖对齐都无人复核 |
| `133df062` preset-smoke keep-alive | 12-21 22:53 | 新 socket 清理逻辑 |
| `11d9a5b2` prune archive + 收紧 static-audit baseline | 12-21 22:53 | 门禁基线被重写；baseline 空档会静默放过 |
| `3b5ba7b6` 38 个 coverage-ratchet 行为 spec | 12-22 08:32 | 新测试断言可能锁错口径 / 假绿（测试面本身不计数，但能暴露真实缺陷） |
| `1b04a011` migrate-team --help | 12-22 08:32 | 同一文件的 `--help` 分支刚修，相邻参数解析值得回咬 |
| 第三轮 29 张修复（G1–G7） | 12-21 15:00–15:57 | 29 个新守卫的相邻分支 = 现成的 L2 |

## 3. 本轮六个杠杆（优先级从高到低）

| 杠杆 | 为什么 | 怎么打 |
|---|---|---|
| **L1 合并接缝 + rc.4 契约** | 649 文件合并后仍 4574 测试全绿——说明补丁可能只是符了旧形状；rc.4 改了 vendor 的 API 与 session 协议，本包的适配器可能悄悄对不上 | 比双亲：文件在两侧都改但自动合并的语义；`package.json` 冲突解法；rc.4 diff 的 Contract 变化与消费者；跑真适配（follow 帧 / session 页 / preset / skills） |
| **L2 首提质量体系的新守卫** | 全新 static audit 与 metrics 从未被外部 red-team；自己写自己测的盲区 | 对 R1 for-of、R5 credentials、`hasMore`、`escape-ledger` 做变异/绕过尝试；读 `first-shot-invariants.spec.ts` 的断言是否真空 |
| **L3 第三轮修复回咬** | 29 张卡修完只过最小复现;相邻分支/新枚举/新对称检查没人测 | 逐条读 round3 fix diff（`git show 055aefea..82610b0f` 等），对其相邻输入做反向枚举 |
| **L4 第三轮未确认候选** | 各域报告里的 leftover 是现成线索（`runtime/tmp/round3/*.md` 的「候选」节） | 逐条复验，能复现的升格；已修的去重 |
| **L5 双投影对拍（Oracle 免费）** | 本仓最高产根因：host 计数 ↔ client 派生、summary ↔ detail、列表 ↔ 计数、`hasMore` ↔ 截断 | 同输入双跑两边或纯函数；差分不变量（计数=列表长、去重幂等、翻页穷尽） |
| **L6 冷区纵深** | 上轮没打穿的区域：公司节点协作、delegation 状态机、cultivation、tools/dev、startup/fs、client UX | 按领域分 scout；先读该域已修卡与红线，再构造真文件 / 真 store 复现 |

## 4. 本轮 W1–W12 探针矩阵（待跑 → 实跑回填）

| 波 | 被测面 | 探针示例（不是全部） | 红判据 / 产出 |
|---|---|---|---|
| **W1** | 6d18e51c 新代码：`company-static-audit` R1 for-of / R5 credentials、`escape-ledger` structuralDebtTop、`first-shot-invariants`、safe-file / bootstrap / hub-server / hub-store / collaboration-inbox / rotate-seats / orient / attention-history | R5 词法作用域绕过（别名 import、解构 readFile、字符串拼接 `.credentials`+`.yaml`）；R1 for-of 是否只看 for 体、不看 if/调用；structuralDebtTop 日期窗口/排序；first-shot 断言空转 | 门禁 fail-open / 假绿 / 统计错 |
| **W2** | 479ffe6e 合并接缝：rc.4 契约、双亲冲突解法、package.json peers、pnpm-lock；被自动合并的两侧改动 | 双亲 diff → merge 结果三方比对；rc.4 改了 vendor 类型/行为但本包仍按旧语义；冲突文件手工核 | 合并丢语义 / 版本错配 / 适配器断裂 |
| **W3** | hub/company-node/duty：hub-store、hub-server、hub-duty、hub-docs、hub-notice-outbox、hub-pulse-sync、duty-host、duty-shell、notice-router、owner-answer-relay、collaboration-inbox-store、provider | 消息状态机 PBT；seq 水位/分页；租约 epoch；wait/sent 终态；outbox dedup 换 URL；公告读回 | 状态机不变量破 / 丢消息 / 越权 |
| **W4** | cultivation：`host/cultivation/cultivation.ts`（1816）、storage、journal、context-read；`lib/cultivation/*` | 命令参数边界（长度/空/角色/多值）；journal 恢复；写闸；归档 purge；上下文候选 | 越权 / 写闸绕过 / 丢记录 / 状态不可恢复 |
| **W5** | delegation：compliance-guards、company-session-pulse、subagent-retry、no-progress-gate、delegation-tree / delegation-terminal | 路径/参数归一化绕过；pulse 状态机 PBT（activeSince、delegationCount、终态）；重试深度；守卫交叉 | 守卫绕过 / 停写闸漏 / 计数错 |
| **W6** | presence / attention / inbox / client contract：`lib/presence/*`、`lib/company/collaboration-inbox.ts`、`client/contract/*` | 四桶 ↔ host 计数对拍；pendingQuestions 去重（1+N）；hasMore 分页；字节预算；mergeSessionProjectionValues；attention-history 读回 | 角标错 / 漏项 / 重复 / 跨席泄漏 |
| **W7** | docs / ledger / accounting / deliverables：`lib/docs/*`、`host/ledger/*`、`lib/accounting/*`、`lib/deliverables/*`、相关 commands | 判据双投影（requirements ↔ prd ↔ delivery）；计数/排序/水位/归档过滤；presented-ledger 两投影；签核 | 假绿 / 误判 / 计数少算多算 |
| **W8** | client UX / i18n / 静态渲染：`client/ux/*`、`client/tabs/*`、`client/index.ts`、`locales.ts`、`client/wiring/*` | 畸形输入的静态渲染（空/缺字段/重复/超大）；locale 成对缺失；handler 守卫（连点/只读）；条件渲染分支 | 白屏 / 错显 / 漏显 / 死键 |
| **W9** | tools/dev / repo / release / deploy / checks：`team.ts`(346)、`rotate-seats.ts`(318)、`team-migration.ts`(129)、`migrate-team`、`hub-backup.ts`、`release/*`、`shipped-shape` | 操作型命令的 --help / 无参 / 脏输入 / 半途失败；release 形状；发布门禁假绿；static-audit baseline | 用户操作失误 → 数据损坏 / 假绿 |
| **W10** | startup / workspace / fs / run-bundle / prompt：`host/startup/*`、`host/workspace/*`、`host/fs/*`、`host/run-bundle/*`、`host/prompt/*`、`src/index.ts`、`company-seats` | fence 路径归一化绕过（Windows/POSIX、~、..foo、symlink）；写闸；bootstrap 落点；watcher dispose | 越权写 / 泄漏 / 假绿启动 |
| **W11** | 第三轮未确认候选池：`runtime/tmp/round3/*.md` 的「候选」节（clientux C1/C2、delegation 1-6、docs 3-4、ledger 线索、presence 1-4、regression 1-15 等） | 逐条复跑；已修的删除；能复现的升格 | 升格 P1/P2 |
| **W12** | 收口：去重 → 聚类 → `pnpm verify` → 写研究记录 → 报告（不修） | 同前 | 批次表 + 最终报告 |

## 5. 执行顺序与预算

1. 先派 8 个域侦察（novelties/merge、hub-duty、cultivation、delegation、presence-contract、docs-ledger、client-ux、tools-dev）并行；主 agent 同时自己打 W1。
2. 第二轮补猎：startup-fs、session/probes、round3 候选复验、merge seam 深挖。
3. 每域先读该域历史卡（`_backlog/_archive/fixed_bugs/`）与 red lines，避免重复；用真文件/真 store/纯函数直接跑（`pnpm exec tsx`）。
4. 候选必须**我复跑一次**再入卡；研究记录写实跑结果，不写「预计」。
5. 每 2–3 波 `pnpm verify`；入卡前查重（`_backlog/_archive/fixed_bugs/` 与 `_backlog/bugs/`）。
6. 真 Docker / 真浏览器 / 真模型按成本后置；本轮不宣称跑了。
7. 本轮入卡号从 BUG-926 起（`_backlog/bugs/README.md` 的 Next BUG ID 行）。

## 6. 定级口径（本轮）

- **P0**：安全围栏/写闸/权威文件被绕过；凭据或私有数据泄漏；测试环境不可信；发布产物/发布门禁假绿导致坏包。
- **P1**：用户可见的数据丢失/错投、越权读、隐私泄漏、真实工作流走不通、状态不可恢复、默认开/静默失效。
- **P2**：有替代路径、影响范围小的边界/文案/显示问题。**只有 P0/P1 计入 20+ 目标。**

## 7. 本轮实跑记录（2026-12-22）

**结果：入账 21 张独立根因缺陷卡（BUG-926..946；6 P1 + 15 P2），全部 `status: 调查中`、只报不修；`pnpm verify` ALL PASS。21 张卡的复现命令逐条实跑过（rc=0），真实输出回填在卡里。**

- 基线：查找时 HEAD `1b04a011`；`pnpm test` 442 files / 4574 tests 全绿；`pnpm verify` ALL PASS（跑在本轮研究文档加入之后）。复核期间同仓另有并发提交 `38965589` / `e4f1e896` / `f51678f6`（只动 notes、tests/checks 与 `checks/lanes/ui-scene.entry.ts`），未改本案源码。
- 侦察：11 个域子代理 + lead 复核（W1 novelties、W2 merge、W3 hub-duty、W4 cultivation、W5 delegation、W6 presence、W7 docs-ledger、W8 client-ux、W9 tools-dev、W10 startup-fs、W11 leftovers），lead 另自跑 R5 callee 与 AttentionTab 流断空态两条；全部实跑临时物在 `runtime/tmp/round4/`（gitignored）。
- 得数：**P1 6 张** = BUG-926/927/928/929（R5 凭据门禁四缺口）、930（deliveryMode 坏引号）、931（子代理主视图 jumpTo）；**P2 15 张** = BUG-932..946。
- 最高产：`6d18e51c` 的 R5 `no-raw-credentials-parse` 新门（4 个可复跑绕过：别名、block taint、字面量早退、callee 名单）；另两处第三轮修复回咬（BUG-922 → 931、BUG-905 → 943）。
- W2 合并接缝：0 条确认。双侧改的 6 文件全部真三方合并；69 个 DSH peer 与 vendor 版本 0 mismatch；rc.4 契约与 CUA default-off 无断点。留 1 条 P2 候选（`_dist/安装手册.md` 的 sha/日期仍是合并前 12-19 的，需 `release --prepare` 重导，未入卡）。
- 复核期剔除：W8-F1「streamAttention 仍用 leadId」被 W6-F1 的同一事实验伪——生产 `follow(sessionId)` 本就 `leadOf(sessionId)`，events 属 lead，streamAttention 用 leadId 正确；错的是 BUG-922 改的 pendingAsks（两个子代理对同一事件流归属给了相反结论，lead 用 `company-session-adapters.ts:58-61` 裁决）。剔除后 lead 补 1 条 `AttentionTab` 流断空态（BUG-946）与 1 条 R5 callee 名单（BUG-929）保持 21。
- 未入卡候选（留档）：merge 安装手册 stale sha；hub-docs baseline 持久化吞 writeTextInside false / 双 root 并发 / tombstone skew / seat-sync 锁；`recoverClaimed` 双 worker；cultivation `recoverPendingRevoke` 静默清 journal；`readSessionContext` parent 校验；`mergePresented` dirSlugs；`isSettledInboxEntry` failed 终态；`applyTeamMigration` 目录合并旧文件残留；`validateCompanyHome` 只封三个 authority 子目录；`isInside` darwin 无条件 lowercase；`release-ready` JSON.parse 不接；`layers` 方括号分词；`SignoffToolView` `in` 原型链 等。
- 未跑（本轮不宣称）：真 Docker / 真浏览器 / 真模型。
- 事故说明：本轮期间同仓另有会话并发提交（`38965589` preset-smoke Note → `e4f1e896` ui-scene keep-alive → `f51678f6` gates-negative 测试），中途因此出现过 tracked 改动与 verify 的 2 FAIL（notes-supersession/notes-format，随后被对方提交收口）。lead 曾按只读边界还原过一次 ui-scene.entry.ts，对方随后提交；本轮只新增 BUG-926..946 二十一张缺陷卡、`_backlog/bugs/README.md`、`_backlog/research/README.md` 与 `_backlog/research/bug-hunt-round4/`，未改生产代码。


## 8. 本轮根因聚类（建议批次，不修）

> 本轮只报不修；下面是给下一轮修复用的聚类建议，不代表已授权。每张卡仍是每 bug 的合同。

| 组 | 卡 | 共同机制 | 建议顺序 |
|---|---|---|---:|
| A · R5 凭据门禁 fail-open | 926、927、928、929 | 6d18e51c 新 `no-raw-credentials-parse` 按源码名/字面量做文本分析：别名、block taint、字面量早退、callee 名单四个盲区 | 1 |
| B · 文档判据双投影 | 930、939、940、941、942 | `metaScalarField` 坏值折成未声明、AC 编号、layers 范围、catalog counts、frontmatter 头行尾——docs 三家判据不齐 | 2 |
| C · Attention 寻址与投影 | 931、938、943、946 | BUG-922/BUG-905 修法回咬（follow 归 lead 但 ownAsks 归 sub；cwd 缺失行赢精确匹配）+ cwd 缓存键 + 流断空态 | 1 |
| D · cultivation 边界 | 934、935 | 命令入口缺 500/16000 长度上限；corrupt verificationHistory 被 verify 覆盖 | 3 |
| E · delegation pulse / roster | 936、937 | `subagent_retry` 结构化返回被计为委派；短职责格被当状态格误判空缺 | 3 |
| F · hub outbox + duty 队列 | 932、933 | BUG-908/916 的「同类排查已点名、未修」残留（只按 dedupKey 删/计次；排队等待不看 signal） | 2 |
| G · tools / fs 边界 | 944、945 | migrate-team 回执计数与实际拷贝不符；`startsWith('..')` 误杀界内 `..foo` | 4 |

- 批量修时的验证底线：每张卡的 `## 复现` 在修前为红、修后为绿；A 组要补「别名 / block / 拼接 / 其它读 API」四类负例，C 组要补**走真 adapter**（不是 mock follow）的子代理用例；F 组与上轮修复账（BUG-908/916）对账。
