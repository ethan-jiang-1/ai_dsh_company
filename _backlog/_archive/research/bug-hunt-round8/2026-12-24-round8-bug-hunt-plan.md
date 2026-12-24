---
topic: 第八轮全仓找 bug 计划与实跑记录——RE-51 / RE-31 消化映射、8 路侦察矩阵、验证与去重口径
intent: 记录第八轮找 bug 的手册消化结论、本仓测试策略缺口、侦察分工与验证口径，并在收口时补上实跑证据、卡片聚类与长期防线建议（只报不修）
---

# 第八轮找 bug 计划与实跑记录（2026-12-24）

> 基线 HEAD：`34e7d261`（第七轮 70 张 `BUG-1063..1132` 已修归档；`5f27d48f` 之后又落了 20 个提交、674 文件 / +21k 行，从未被 bug hunt 覆盖）。
> 约束：**只报不修**——零 `packages/company-pack/src/`、`tests/`、`checks/`、`tools/`、`docs/`、`vendor/dsh/` 改动；探针只落 gitignored 的 `runtime/tmp/`。
> 手册来源：`20-deliverables-classics-craft`（RE-51，Tests-as-Data / 约束型 DSL / 审批投影 / 多 Runner / 三域保护 / Runner 元验证 / 反认知投降）与 `20-deliverables-classics-dynamic`（RE-31，变异 / 差分 / 蜕变 / PBT / Fuzz / 特征测试）。

## 1. 手册消化 → 本仓测试策略缺口

本仓已有相当完整的证据阶梯（58 道结构门禁、30 份门禁自测、keyless 单测 450 份、真挂载冒烟、replay 5 场景、覆盖率棘轮、7 份 property spec、手写热区变异、`gate-mutation` 分支变异、具名 `BUG-nnn` 棘轮）。对照两本手册与前七轮逃逸样本，本轮锁定 **6 处系统性盲区**：

1. **第七轮之后的新代码零猎区（RE-31 Ch.05「合入补丁即回归源」）**：`5f27d48f..HEAD` 的 L1 结构减法重构（91 个 src 文件 / +3096 行：frontmatter 与 catalog 原语统一、run-bundle paths 统一、`hostDirectFs`/`frozenHeaderRead`/`clientRawSlotRegister` 允许清单排干、legacy 方法迁移删除、cultivation 与 HQ 热点拆成判别联合状态机）、L4 评测去污与 verifier 校准、flake 观测与 CI 成本治理、覆盖率棘轮与静态审计 R1–R6 硬化、`vendor-artifacts` / `cli-args` / `attention-history` 新文件。重构与新原语是回归与新缺陷的最高密度区。
2. **judge 自身的假绿（RE-51 Ch.05「Gate Presence ≠ Safety Invariant」；RE-31 Ch.07「门禁还在 ≠ 语义安全」）**：门禁只查接线不查调用表、归档缓存可伪造、扫描面为空时 `ok(×0)`、词表型门禁可换说法逃逸、`>2MB` 静默跳过、正则抽源码字面量取第一处匹配。
3. **契约数据零写锁（RE-51 Ch.05 三域保护）**：`snapshots/**`（UI 金样、replay sidecar 与 `workspace.expected/`、两套 corpora）归 docs-only 面，push 只跑 `verify`；`--refresh-expected` / `--refresh` 在 scripts / hooks / CI 里无任何封禁。契约数据与 Runner 同属可写域 = 回归网可被一条命令洗白。
4. **测试自身完整性（RE-51 Ch.01 弱断言；RE-31 Ch.03 PBT 七类空壳）**：无「弱断言 / 空 `it` / 同义反复 / 早退过滤 / 镜像复写 / 生成器退化」扫描；mock 形状 vs 真实产出形状的漂移只在 deploy 面被抓过一次（`BUG-1123`）。
5. **守门解析器 vs 执行器分裂的新切面（RE-31 Ch.02 ParseGap）**：围栏的补丁路径提取 vs vendor 补丁执行器、各处独立 `JSON.parse` 的重复键/原型走私、`no-progress-gate` 的 `canonicalJson` 碰撞、replay 归一化过度清洗。
6. **维护面 22k 行几乎未猎（RE-51 Ch.04 多 Runner / 模拟漂移）**：`tools/lib/core`（23 文件）、`tools/lib/company`（12）、`tools/lib/probe`（7）、`tools/lib/dev`、`tools/lib/release`、`tools/lib/repo`、`tools/drivers`、`tools/deploy`、`tools/repo`；以及 `checks/lanes` 8.5k 行车道。

## 2. 八路只读侦察矩阵

| 路 | 覆盖域 | 武器侧重 |
|---|---|---|
| Scout 1 `hunt-eval` | `tools/lib/eval/*`、`tools/drivers/sdk-eval-driver.ts`、`tools/lib/session/*`、verifier 校准语料与审计 | Oracle 独立性 / fail-open / 统计口径 / Rc-Mb 双路对拍 / 归一化等价 / 脱敏 |
| Scout 2 `hunt-gates` | 新增与重写的门禁/审计/棘轮/基线豁免、CI 工作流、hooks、其余 ~50 道门禁的元探针 | 门禁元探针（fail-open、空集、未知 flag、词法盲区、数值边界、路径边界） |
| Scout 3 `hunt-l1-host` | L1 重构后的 `host/run-bundle`、`host/ledger`、`host/{startup,workspace,fs,logging}`、`lib/shared`、`lib/docs`、`lib/{deliverables,company}` | 特征化差分（重构前后行为对拍）/ 解析分裂 / legacy 适配器等价 / 状态机 / 写闸 |
| Scout 4 `hunt-host-services` | `host/company-node`、`host/hub`、`host/commands`、`host/delegation`、`host/cultivation`、`lib/{company,presence,cultivation,delegation,accounting}` | 鉴权与归属 / 并发与取消 / 状态机与 DAG / 守卫 vs 执行器 / 蜕变守恒 |
| Scout 5 `hunt-client` | `client/{contract,ux,tabs,wiring,startup,preset-picker,cultivation,ui}`（约 30k 行） | 有损投影 / 跨盘串数据 / 竞态 / 畸形载荷 / 命令注入 / i18n 置换 |
| Scout 6 `hunt-tools` | `tools/lib/{core,company,probe,dev,release,repo}`、`tools/{repo,release,deploy,dev,drivers,archive}` | 模拟漂移 / shell 稳健性 / 路径与软链 / CLI 解析 / 往返 / 脱敏 / 发布指纹 |
| Scout 7 `hunt-r7-regress` | 第六/七轮修复批（`388215ef`…`ab488e9e` 等）与第七轮后 20 个提交 | 修复不完整（兄弟实例）/ 修复引入新缺陷 / 已修判定与实现不符 |
| Scout 8 `hunt-content-tests` | `presets/**`、`content/**`、`snapshots/**`（金样 / replay / corpora）、`tests/**` 自身完整性 | 契约数据污染 / 金样锁死错误行为 / 弱断言与空壳 PBT / mock 漂移 / skip 逃逸 |

## 3. 验证与去重口径（收口前必须满足）

- **证据**：每张卡必须有精确 `文件:行号` + 关键片段，且有可执行复现命令；实跑过的写实测输出，未实跑的标注「未实跑」并给最小探针。
- **去重**：与 `_backlog/_archive/fixed_bugs/`（及 `suspended_bugs/`、L1 冷账）逐条比对；兄弟实例与回归要写清与原卡的区别。
- **定级**：安全越权 / 数据覆写或丢失 / 门禁失明假绿 / 备份与发布不可用 / 判据被污染 = P0 候选；崩溃、死锁、跨盘串数据、静默丢字段、判据分裂、局部漏检 = P1；其余 P2。
- **证伪留痕**：被证伪的假设也记录，不抹掉。
- **不改树**：所有探针落 `runtime/tmp/`；`vendor/dsh/` 零字节改动。

## 4. 实跑产出（收口结果）

- **总计**：新立 **48 张缺陷卡（`BUG-1133..1180`：6 P0 + 42 P1）**，全部 `status: 调查中`、`opened: 2026-12-24`；**零修复**（`packages/company-pack/`、`tests/`、`checks/`、`tools/`、`docs/`、`vendor/dsh/` 零字节改动）。
- **证据标准**：48 张全部有精确 `文件:行号`、可执行复现命令（围栏代码块）与实测输出（绝大多数由 lead 在收口前亲自重跑复核，非只信子代理转述；未实跑的写盘/破坏路径在卡内明确标注「未实跑」及原因）。
- **基线核对**：立卡前在基线 HEAD 上跑过一轮 `run-gates.ts --no-cache`（58 门全 PASS）；新卡入账后再跑 `pnpm verify --no-cache` 验证簿记门禁。
- **去重**：每张卡在立卡前对照 `_backlog/_archive/fixed_bugs/`（及 L1 `ledger.json`）核对；与已修卡同族的均在卡内写明「兄弟实例 / 修复引入的新缺陷 / 修复不完整」及区别。侦察过程中 4 组重复报告（`gate-wiring`、UI 金样、`fix-evidence` 缓存、`roster-consistency`）已合并为单卡，并把后到的硬证据（如整轮 verify 零 `security-scan` 行）并入对应卡。

## 5. 6 张 P0 清单（建议最优先处理）

| 卡 | 一句话 | 失效性质 |
|---|---|---|
| BUG-1133 | `backlog-liveness` 归档缓存可伪造 → `skipArchivePools` 跳过整个归档池（含 P0/多卡批盲审硬闸） | 门禁假绿、零 git 痕迹 |
| BUG-1134 | `fix-evidence` 归档缓存可伪造 → 零读卡 `ok(×N)`（本地与 pre-push 面；CI fresh clone 无 `runtime/` 不受影响） | 门禁假绿 |
| BUG-1135 | `gate-wiring` 只查 import 不查 `GATE_MODULES` → 摘掉 `security-scan` 后整轮 verify 零执行仍报「零静默哑弹」 | 门禁失明 |
| BUG-1138 | UI 金样形状判据只查非空（改成 `x` 仍 PASS），且 `--expected` 在 CI / hooks / package.json 零调用 | 回归网失明 |
| BUG-1141 | `company-root-carriers` 只认静态 import 的 fs 绑定 → `createRequire` / 动态 `import()` 写盘逃逸 | P0 级写入口门禁可绕 |
| BUG-1169 | `coverage-ratchet --summary <任意 json>` 不跑测试即 PASS（0.24s） | 覆盖率棘轮可被一个 flag 关闭 |

## 6. 建议修复批次（按共同根因聚类，暂不执行，待用户授权）

> 注意材料性边界（[policy §P1-B](../../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：本轮 48 张多为 P0 或触碰 `company-pack` 公开行为 / 已记录决定的**材料性**缺陷，不能靠翻 `修复就绪` 自授权，须用户明确授权后按批推进；每批修复按现行硬闸要求独立盲审（`审查：agent`），P0 与多卡批禁止 `审查：跳过`。

| 建议批 | 卡片范围 | 共同根因 | 建议顺序 |
|---|---|---|---|
| R8-B1 缓存与接线假绿（P0 簇） | 1133, 1134, 1135, 1169, 1170 | 缓存/摘要无出处绑定、接线只查 import 不查调用表、flag 旁路棘轮 | 1 |
| R8-B2 写入口门禁与空集假绿 | 1141, 1136, 1171, 1174, 1180, 1172, 1173 | 门禁按语法形状/正则 allowlist、零扫描对象当通过、豁免面过大 | 2 |
| R8-B3 契约数据三域保护与金样 | 1137, 1138, 1138 关联的 `--expected` 零调用、1176, 1177, 1178, 1179 | 契约数据与 Runner 同域、刷新开关无封禁、判官存在 ≠ 被执行、`|| true` / stderr 吞判词 | 3 |
| R8-B4 frontmatter 原语收口与 5 个 consumer 特征化对拍 | 1151, 1152, 1153, 1154, 1155 | 同文件两套 frontmatter 存在性检测器；L1 切原语未做 old/new 对拍导致严格化漂移 | 4 |
| R8-B5 脱敏与模型可见输出 | 1157, 1158, 1149 | 路径脱敏前视断言漏 ANSI/前缀、URL_SHIELD 保留 userinfo、模型可见面无凭据脱敏、导出脱敏自检同源失明 | 5 |
| R8-B6 评测判官与语料污染 | 1148, 1150, 1166, 1167, 1168 | unverified 计入 TP 且语料 good 在前 bad 在后、子代事件来源两份实现漂移、baseline 点名埋点、金标与 rationale 矛盾、中立路径死映射 | 6 |
| R8-B7 台账/交付物解析与身份键 | 1140, 1142, 1159, 1162, 1163, 1164 | tools 孪生 `parseMeta`/`metaProblemsOf` 双实现漂移、坏引号保留原文进 slug、`#`/块标量未转义、verdict preamble 不入哈希、全 `-` 行静默丢 | 7 |
| R8-B8 客户端待办/子代理/动作与守卫注入 | 1145, 1146, 1147, 1160, 1165 | 160 字折叠文本当跨源去重键、失效键漏 address、LivePending.cwd 写入侧缺失、reconciling 短路 pendingReconcile、UI 未收口 throw | 8 |
| R8-B9 工具链运维安全 | 1139, 1143, 1144 | lease 合成 holder 未验活即 SIGTERM、prune 未登记项 days:0 + 子串巧合保护、release --stamp 无条件 dirty=false | 9 |

## 7. 证伪与边界留痕（防止后续误报 / 误修）

本轮多路交叉验证中，以下直觉上「很像 bug」的假设被实跑**证伪**（不立案）：

1. **补丁路径围栏欠提取**：`extractApplyPatchPaths` vs vendor `parsePatch` 2000 组 seeded 对抗补丁（heredoc / CRLF / Move 前置 / 截断 / 嵌套 Begin）实测 fence == exec 929、欠提取 **0**（fence 只在 exec 拒绝时多提取，方向 fail-closed）。
2. **`isInside` 前缀串染、`readBoundedRegularFileNoFollow` off-by-one、`parseLinuxProcStartTicks` 畸形输入抛错、lease 软链绕过 `acquireCompanyLease`**：均证伪（软链锁在 `:322-329` 读 age 之前已拒）。
3. **client i18n 键集 / 占位符漂移**：zh/en 各 857 键，onlyZh / onlyEn / 占位符不匹配 / en 内 CJK 全部为 0（证伪）。
4. **Rc/Mb 内存 Map 路径 vs 真目录路径结论不一致**：同一 fixture 两路对拍一致（证伪）；`takeBounded` / `boundCollaborationInbox` 守恒、`mergePresented` 单调均成立。
5. **hub HTTP 越权与畸形请求**：13 个跨席位越权动作全部 403；58 个畸形请求（超大 body / chunked / 重复头 / 非法 JSON / 路径穿越 / 错 token / CAS 过期）全部 4xx 且 store 零副作用，零 500、零未处理拒绝（证伪）。仅发现未校验 `content-type`（未达 P1，未立案）。
6. **命令走私（client 侧）**：`request-signoff` 的 `::` / `--slug=`、`cultivation-actions` 的 `UNSAFE_COMMAND_TOKEN_RE`、host 侧 `indexOf('::')` 口径一致，守得住（证伪）。
7. **CI fresh clone 上伪造 `runtime/cache/verify/` 缓存**：不成立——`readCleanArchiveSnapshot` 要求非浅克隆、`realpath(toplevel) === realpath(root)`、监视目录 `git status --porcelain` 为空；CI fresh clone 无 `runtime/`。故 BUG-1134 卡内已明确标注「本地与 pre-push 面 P0、CI 不受影响」。
8. **7 个既有 PBT 生成器退化**：client 两份 property spec 生成器非退化、两分支覆盖充分（证伪）；host fence 的 220 组 trial 实际只有 12 个不同路径串（多样性弱，但属资产质量问题，未达 P1 未单独立卡）。

## 8. 建议沉淀的长期测试防线（RE-51 / RE-31 落地）

1. **判据出处绑定（RE-31 Ch.05「三臂证明」+ Ch.07 反作弊）**：所有吃文件输入的棘轮/门禁（覆盖率 `--summary`、`runtime/cache/**`、replay sidecar）必须校验「输入由本次真实运行产出」（绑定 HEAD + tree + 生成器进程写入证明），杜绝「伪造产物喂判据」。本轮 2 张 P0 缓存伪造 + 1 张 `--summary` 假绿同根。
2. **门禁元测试全量派生（RE-51 Ch.05 Gate 05 反常探针）**：把 `tests/checks/meta-gate-fail-closed.test.ts` 的硬编码 4 门改为遍历 `checks/gates/*.ts` 全部 58 门，统一跑「空骨架树 / git 报错 / 未知 flag / 超 2MB 文件 / 全软链目录」元探针矩阵；`gate-wiring` 同时核 `GATE_MODULES` 调用表与目录双向相等。
3. **frontmatter 单一存在性原语 + 消费者特征化对拍（RE-31 Ch.05 Characterization）**：`splitFrontmatter` 与 `frontmatterEndOffset` 合一；今后任何「收口到统一原语」的重构必须先对全部 consumer 跑 old/new 特征化差分（本轮 L1 一次切原语在 5 个 consumer 上产出 5 张回归卡）。
4. **契约数据三域写锁（RE-51 Ch.05）**：`snapshots/corpora/**`、UI 金样、replay sidecar 与 `packages/company-pack/src/**` 在权限上分离——改金样/语料的 diff 不得与改实现同批自审，CI 至少跑一次 `ui-scene --isolated --expected` 与契约内容断言（而非只查非空）。
5. **校准语料「答案不可由提示推出」不变量（RE-51 Ch.03 独立 Oracle + RE-31 Ch.07）**：`validateVerifierCalibrationCorpus` 增加两条机械判据——提示词不得含 `REQUIRED_DEFECT_CATEGORIES` 关键词；坏稿 rationale 必须引用本 `methodPack` 内真实存在的 check-id。校准指标里 `unverified` 占比硬上限 > 0 即 fail-closed。
6. **孪生实现薄封装化**：`tools/lib/company` 与 `packages/company-pack/src/lib` 的同名函数（`parseMeta` / `metaProblemsOf` / `deliverables` 等）收敛为单一实现 + 薄适配；对拍 spec 必须从原始输入分别喂两侧（不得把一侧解析好的 `fields` 喂给另一侧）。
7. **盲审硬闸覆盖修复后新提交**：`5f27d48f` 之后的 20 个提交（L1 重构、L4 评测、flake 观测、静态审计硬化）虽未走 bug-hunt，但带来了大量回归；建议把「跨模块原语收口 / 大规模重构」强制纳入 `interrogate` 独立盲审范围。
