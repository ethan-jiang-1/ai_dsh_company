---
status: 已结
opened: 2026-12-29
---

# R4-W0：强执宿主工具工厂、Layer-1 闭洞与离线 Eval 隔离

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（并行双轴独立只读盲审 Standards+Spec；3 项 BLOCKER 已于 `4033490d` 修复并复验）
>
> **结论/去向**：note — [implemented Note](../../../notes/implemented/architecture/2026-12-29-r4-enforcing-host-tools-layer1-and-eval-isolation.md)

**问题与期望结果：** 来源于 [四轮剥洋葱研究](../research/what-and-eval-onion-round4/README.md)（前置解锁波次 `R4-W0`）。将全部 6 个全局宿主工具收拢到真正包裹 `execute()` 的 `defineCompanyHostTool`，放开 `validate_deliverable` 至全公司角色（support 仍全禁），修精确 slug 重名判定，堵死 `quality_loop_verify` Layer-1 预检 5 处 fail-open 漏洞，并将离线 Eval 与浏览器、外网 `web_search`、递归子代理隔离且对全部 `outcome === 0` 落脱敏 trace。
**当前情况：** `EXP-R4-2/3/4` 已证实 `signoff-tool.ts` 零 `sandboxPolicy` 检查、`cultivation.ts` 无 `fs` 分支绕过 `sandboxPolicy`、`verdict-hash-tool.ts` 手抄 35 行守卫、`workspace-doors.ts` 裸用 `defineTool`、`init_motion` `endsWith('-slug')` 假冲突、`validate_deliverable` 封杀 CMO、Layer-1 预检生产必 fail-open、`sdk-eval-driver.ts` 仅超时/报错留 trace。
**未决问题：** 无（蓝图第四节 5 题已由用户拍板授权 `/goal` 逐波落地）。
**下一步：** 执行 R4-W0 代码与红→绿测试，通过定向验收后提交独立 commit。

## 范围与排除项

- **范围**：`defineCompanyHostTool` 强执封装与 6/6 全局工具迁移、`validate_deliverable` 放开至 `all-company-roles`、`init_motion` 精确重名检查（含 `deliverables-archive/`）、Layer-1 预检五洞闭死、`sdk-eval-driver.ts` / `tier-a-eval.ts` / `tier-a-cases.ts` / `behavior-eval.entry.ts` 隔离与全 `outcome === 0` 留 trace。
- **排除项**：不修改 `vendor/dsh/`（§P0）；不改 `verdict-hash` 算法；不删历史 `BUG-NNN` 注释；不引入 `as unknown as` 逃生强转。

## What 契约

- **Current -> Desired**：`defineCompanyHostTool` 仅包 2/6 工具且不拦 `execute()`，`validate_deliverable` 封杀 CMO，`init_motion` 后缀误判，`quality_loop_verify` 生产必 fail-open，Eval 混入外网 `web_search`、真 Chromium、递归子代理且非超时零 trace → 全部 6 个全局工具经工厂强执写闸与 read-only 沙箱（带 `onBlocked` 输出映射），`validate_deliverable` 放开至 `all-company-roles`（support 仍全禁），`init_motion` 精确比对 slug（含 `deliverables-archive/`），Layer-1 预检统一兼容 `Artifact path:` / 中英文加粗表格 / 表头列解析并 fail-closed，离线 Eval 隔离浏览器与联网并在 Lead `turn/end` 与全部 `outcome === 0` 落脱敏 trace。
- **失败路径 User Stories**：① read-only 沙箱下调用 `request_signoff` 或无 `fs` 兜底的 `cultivation_propose` 零落盘拒写；② CMO 调用 `validate_deliverable` 自检 `drafts/mrd.md` 可过，而 `quality-loop-verifier` 调用必被拒；③ 按 `quality-loop/SKILL.md` 格式传 `Artifact path:` 指向 `cal-bad-01` 或缺稿时在 0 token 下阻断；④ 中文 `| 固件 | 纳入 |` 报 `SA-P02`，5 列表格不误报 `VV-P03`，6 列无数字伪指标报 `VV-P03`；⑤ 既有 `2026-12-29-foo-bar` 不阻断新建 `slug: 'bar'`；⑥ `tier-a-ceo-init-and-delegate-cmo` 在 Lead `turn/end` 收口（不触发活子代理与 `web_search`），静默 `0 tok` 退出必留 trace。
- **Schema / 硬不变量**：零 `as unknown as`；`HOST_TOOL_TIERS` 与注册工具双向闭合；零改 `vendor/dsh/`；各写工具既有输出 schema 零漂移。
- **预约定公开 Seam（抓什么 / 漏什么 / 耗时）**：`defineCompanyHostTool` + `runQualityLoopLayer1Precheck` + `sdk-eval-driver` 隔离选项（抓越权/漏检/外网抖动与静默失败无 trace，漏远侧真模型语义，单测 <3s）。
- **Out of Scope**：不改 `verdict-hash` 哈希算法、不改 `vendor/dsh/`、不在此波修改预设正文（归 W3）。

## 已知与未决

- 历史 ADR 与否决边界核对：`vendor/dsh/` 零字节只读（§P0）；`docs/contracts/host-and-lib.md` 当前余量仅 12B，本波注意 `doc-budget`（W1 再扩宽）。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/host/shared/company-host-tool.spec.ts tests/host/commands/ tests/host/governance/signoff-tool.spec.ts tests/host/index/host-composition.spec.ts` | 6/6 全局工具走工厂强执；read-only 零落盘拒写；CMO/CFO 过 `validate_deliverable` 而 support 拒；精确 slug 判定 | 任意写工具穿透沙箱、support 越权或 `foo-bar` 阻断 `bar` |
| `pnpm exec vitest run tests/lib/docs/quality-loop-precheck.spec.ts tests/host/delegation/compliance-guards.spec.ts` | `Artifact path:` / `handoff-r<N>.md` / 缺稿 fail-closed / 中英文加粗 `SA-P02` / 动态列 `VV-P03`；`cal-bad-01/04/06/07/08` 5/5 拦截、`cal-good` 0/9 误杀 | 任意机械坏稿漏检或好稿误杀 |
| `pnpm exec vitest run tests/tools/sdk-eval-driver-trace.spec.ts tests/tools/tier-a-cases.spec.ts` | `DSH_COMPANY_BROWSER=off`、`session.patch.yml` 剥 `tool-web`、Lead `turn/end` 收口、全部 `outcome === 0` 落 trace | 缺隔离项或非超时 `outcome === 0` 丢 trace |
| `pnpm typecheck && pnpm lint && pnpm dup && pnpm verify --only doc-budget,notes-format,notes-supersession,md-links,bare-path,src-layering --fail-fast` | 全绿且零 `as unknown as` | 任一类型、lint、重复率或结构门失败 |

## 关闭条件

- 上表全部验收命令实跑全绿，已补 W0 Note 并挂链，经并行双轴盲审无未决 blocker。

## 落地证据

- 改了哪些系统面：`packages/company-pack/src/host/shared/company-host-tool.ts`、6 个全局工具、`packages/company-pack/src/lib/docs/quality-loop-precheck.ts`、`packages/company-pack/src/host/delegation/compliance-guards.ts`、`tools/drivers/sdk-eval-driver.ts`、`tools/drivers/tier-a-eval.ts`、`tools/lib/eval/tier-a-cases.ts`、`tools/lib/eval/eval-isolation.ts`、`checks/lanes/behavior-eval.entry.ts`（commits `832fd8e7`、`4033490d`）。
- 实跑命令与结果：`pnpm verify`（56/56 PASS，仅预期 `dist-freshness` 警告）、`pnpm test`（474/474 文件，5321/5321 用例）、`pnpm test:checks`（33/33 文件，356/356 用例）、`pnpm typecheck`、`pnpm lint`（`company-static-audit` 0 违例）、`pnpm dup`（0 clones）、`pnpm coverage:ratchet` PASS（`eval-isolation.ts` 100%/100%，`tools/lib/eval` 96.02/88.22）；`vendor/dsh/` 零字节改动。
