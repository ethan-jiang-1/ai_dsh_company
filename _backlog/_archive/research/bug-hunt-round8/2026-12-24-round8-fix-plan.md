---
topic: 第八轮 48 张缺陷卡（BUG-1133..1180）分批修复计划与执行台账
intent: 记录用户 2026-12-24 明确授权修复全部第八轮缺陷卡后的 10 批分组（按共同根因与文件归属聚类）、每批红→绿证据、独立盲审与归档状态
---

# 第八轮 48 张缺陷卡分批修复计划与执行台账（2026-12-24）

> 授权：用户 2026-12-24 先要求 `git commit`（已提交 `071bb63c`，含全部 48 张 `调查中` 卡与研究材料），随后明确指示：「先提交, 然后思考一下如何修所有你发现的BUG, setup goal 最好一批一批修, 有关联的在一起, 明白? 静默自主推进，遇到困难自行克服，直到所有的bug修复」。
> 材料性授权：本授权明确覆盖 P0 与触碰 `company-pack` 公开行为 / 合同 / 门禁的**材料性修复**；但按 `_backlog/README.md` 盲审硬闸与 `backlog-liveness`（`opened ≥ 2026-12-24`），每批在归档前必须经无历史上下文只读子代理独立盲审（`审查：agent（独立盲审 …）`），P0 与多卡批禁自审。

## 1. 批次划分（共 48 张，关联的在一起；互不重叠）

| 批次 | 卡片（严重级） | 共同根因 / 涉及文件 | 状态 |
|---|---|---|---|
| R8-F1（5） | 1133(P0), 1134(P0), 1135(P0), 1169(P0), 1170(P1) | 门禁缓存与覆盖率棘轮出处：`backlog-liveness.ts` / `fix-evidence.ts` 去掉可伪造归档缓存旁路（无缓存全检实测仅 ~1.6s）；删除 `archive-cache.ts`；`gate-wiring.ts` 对 `GATE_MODULES` 与目录/import/解构双向核对；`coverage-ratchet.ts` 拒收无出处 `--summary` 跳过测试与脏树 `--from-existing`、`--bootstrap` 仅限首次无基线；`fix-evidence` 空目录 fail-closed | 进行中 | 已修并归档 |
| R8-F2（7） | 1141(P0), 1136, 1171, 1174, 1180, 1172, 1173 | 门禁元防线与空集假绿：`company-root-carriers` fs 绑定覆盖 `createRequire`/动态 `import()`；`roster-consistency` 改用 AST/剥注释取数组；`meta-gate-fail-closed` 遍历全部 58 门空骨架树必 fail/skip + 相关门禁补零集判据（`fix-evidence` 空目录已在 F1 落地）；`replay-scene-liveness` 零场景 fail-closed；`script-triggers` 按 `ctx.root` 现场扫描；`tracked-secrets`/`tracked-token` 超限 fail-closed 或分块扫；`tracked-portability` 取消 `snapshots/` 整树豁免与零断言 | 待开始 | 已修并归档 |
| R8-F3（7） | 1137, 1138(P0), 1175, 1176, 1177, 1178, 1179 | 契约数据三域保护、审计/CI 执行通道与豁免治理：`asset-lanes.ts` 把 `snapshots/corpora`/`replay` 移出 docs-only 并封禁 CI/hook `--refresh*`；UI 金样加内容不变量判据 + CI 真跑 `--expected`；`company-static-audit` 豁免治理覆盖全部棘轮图与 cast 基线；给未接线审计注册真实执行通道、`escape-rate-audit` 默认熔断阈值；weekly lane 默认跑 `MUTATION_FULL=1`；`refactor-drift-audit` 未定位退回 fail-closed；`ci.yml` 去掉 `flake-audit` 的 `|| true` | 待开始 | 已修并归档 |
| R8-F4（5） | 1151, 1152, 1153, 1154, 1155 | frontmatter 存在性单一原语与 5 个消费者特征化对拍：`markdown-shape-core.ts` 统一 `splitFrontmatter` / `parseFrontmatterScalars` / `frontmatterEndOffset` 判据并排除 frontmatter 内围栏被 `extractJsonBlock` 当账本；`bootstrap.ts` / `charter-docs.ts` frontmatter 缺键回退 legacy；`company-identity.ts` 与 `charter-docs.ts` 统一 `strictScalar` 口径；键锚定/空白形状对历史盘宽容读或给出区分错误文案；先对 5 个 consumer 跑 old/new 特征化矩阵再定判据 | 待开始 | 已修并归档 |
| R8-F5（3） | 1157, 1158, 1149 | 脱敏与凭据保护：`path-sanitize.ts` 去前视过宽、先剥 ANSI、收紧 `URL_SHIELD` 的 userinfo、补根集合与双斜杠/转义斜杠形态；`tool-output-sanitizer.ts` 接凭据脱敏（复用 `redactLogText` 或共同原语）；`feedback-trace.ts` 补 CLI 空格旗标 / 裸 JWT / 多词值 / userinfo 且让 `findUnsanitizedLeaks` 独立于脱敏路径做探测 | 待开始 | 已修并归档 |
| R8-F6（5） | 1148, 1150, 1166, 1167, 1168 | L4 评测判官与校准语料去污：`verifier-calibration.ts` / `verifier-calibration-audit.ts` 对 `unverified` 占比 fail-closed、预算截断与类别解耦、报告打印 `unverifiedCount`（并改掉钉死错行为的旧 spec）、`loadVerifierCalibrationCorpus` 路径包含校验、去掉 `baselineLine` 对埋点的点名 + 扩充泄漏词表/严格化 `parseVerifierVerdictText` 围栏排除、`neutralArtifactPathForMethod` 剥版本后缀、修正 `methodPack` 与 rationale 的 check-id 归属和 `cal-bad-05` 自曝注释；`session-diagnose.ts` 子代来源对齐 `session-evidence.childLinks` 并对孤儿节点 fail-closed | 待开始 | 已修并归档 |
| R8-F7（3） | 1140, 1142, 1159 | deliverables meta 双实现与身份键：`tools/lib/company/deliverables.ts` 的 `parseMeta`/`metaProblemsOf` 与 `src/lib/deliverables/deliverables-catalog.ts` 收口（日历判据 + YAML 标量 + frontmatter 同源或薄封装）；parity spec 改为两侧都从原文解析再对拍并补夹具；`problems` 非空时 `deliverableSlug` 回落目录名、`presented-ledger` / `deliverables-index` 不写入垃圾键 | 待开始 | 已修并归档 |
| R8-F8（3） | 1162, 1163, 1164 | 文本往返与完整性：`cultivation` reject 理由写入前做 YAML 安全编码；`verdict-hash` 头行 preamble 纳入哈希/拒绝非空头前内容并补 `check` 覆盖；`parseMotionLedger` 分隔行仅限表头后首行，其余全 `-` 行进 `badRows` | 待开始 | 已修并归档 |
| R8-F9（5） | 1145, 1146, 1147, 1160, 1165 | 客户端投影与重入守卫：attention 跨源去重键不再用 160 字折叠 `what`；三处历史扫描失效键纳入完整 address；`LivePending.cwd` 写入侧填充或消费侧 fail-closed；`for-each-agent` 修正 `reconciling` 与 `pendingReconcile` 判断顺序；`cultivation-actions` 六个构造器统一失败语义或四个 UI 调用点收口 try/catch | 待开始 | 已修并归档 |
| R8-F10（5） | 1139, 1143, 1144, 1156, 1161 | 运维与 host 运行时安全：`dev-process` lease 合成 holder 必须 `verifyPidIsDshInstance` 才发 SIGTERM；`prune-runtime` 未登记项最小年龄 + 备份/部署/凭据显式 allowlist + 路径引用匹配；`release.ts` 全脚本 `exitOnUnknownFlags`、`stamp` 写真实 `dirty`；`no-progress-gate` `canonicalJson` 有界深度不抛、顺带修同函数哨兵碰撞/`localeCompare` 排序与 `contentSignature` 安全序列化；`rotating-log` 目标软链时仍保上限（unlink 后 rename 或轮换） | 待开始 | 已修并归档 |

## 2. 每批统一闭环（硬判据）

1. **先红**：在对应既有 spec（或 `tests/checks/*.test.ts`）加带 `BUG-<号>` 的 `it`/`test` 标题与 `// 负例留证 2026-12-24：…BUG-<号>…` 留证行；在未修代码上用同一条命令实跑得到非零退出，红日志存 `runtime/reports/r8/`（gitignored）。
2. **修复并转绿**：实现修复；运行与「红」**完全相同**的命令确认全绿，再跑受影响模块 spec / `pnpm typecheck` / `pnpm lint` 与静态门 `company-static-audit`。
3. **修复提交**：提交代码 + 回归测试 commit（此时卡仍在 `_backlog/bugs/`），得到 `FIX_SHA`；若盲审后需修补，用新提交或 amend 后重取 `FIX_SHA`，保证归档卡引用的 sha 是 HEAD 祖先且日期 ≥ `opened`。
4. **独立盲审**：派无历史上下文的只读子代理审查 `git show <FIX_SHA>` 与复现探针（仅许 `runtime/tmp/` 临时文件、零改仓），blocker 必须清零或修复复验通过后才归档；卡头写 `审查：agent（独立盲审 <sha>）— …`。
5. **归档提交**：卡 frontmatter 改 `status: 已修`，卡头写 `状态：已修（<FIX_SHA>）`、`留痕：commit <FIX_SHA>`，补 `## 修复证据`（`- 改动面`、`- 红`、`- 绿`、`- 提交：commit <FIX_SHA>` 四行，红绿同一反引号命令）；相对链接深度加一层 `../`；`git mv` 到 `_backlog/_archive/fixed_bugs/`，同步 `bugs/README.md` 活跃表与 `_archive/fixed_bugs/README.md` 倒序表及计数，跑 `pnpm exec tsx tools/repo/bug-coverage.ts --write`，跑全量 `pnpm verify`（无缓存复核一次）全绿后提交归档 commit。

## 3. 执行日志（每批完成后回填）

| 批次 | 修复 commit | 归档 commit | 红→绿命令与结果 | 盲审结果 |
|---|---|---|---|---|
| R8-F1 | 63de1b94 | 69b084ec | 逐卡见卡内 `## 修复证据`（红→绿同一命令，日志 `runtime/reports/r8/`） | PASS（首轮 2 blocker 修复后复验 blocker 0） |
| R8-F2 | 51bfd984（+ 复核加固 d63fbba5） | 50b4d161 | 同上 | PASS（blocker 0；复核加固 d63fbba5） |
| R8-F3 | b67fcfce（+ 盲审修复 eaf34fd0） | 832996f0 | 同上 | PASS（首轮 2 blocker 修复后复验 blocker 0） |
| R8-F4 | fdf44dd1（+ 盲审修复 d4d53950） | b5a744ca | 同上 | PASS（首轮 3 blocker 修复后复验 blocker 0） |
| R8-F5 | 1449b2db（+ 盲审修复 3434a113） | 7ee3618e | 同上 | PASS（首轮 4 blocker 修复后复验 blocker 0） |
| R8-F6 | 27ec5fa1 | 2145af67 | 同上 | PASS（blocker 0） |
| R8-F7 | 996cea8b | d31282c5 | 同上 | PASS（blocker 0） |
| R8-F8 | d9b85ac2（+ 盲审修复 99512071） | 81e98bce | 同上 | PASS（首轮 3 blocker 修复后复验 blocker 0） |
| R8-F9 | 8706bafb | b2a388bd | 同上 | PASS（blocker 0） |
| R8-F10 | 87eb4242（+ 盲审修复 5476fe88/6bb9d45c/fbb98713） | 见归档 commit | 同上 | PASS（首轮 1 blocker 边界 + 两轮新 blocker 修复后复验 blocker 0） |
