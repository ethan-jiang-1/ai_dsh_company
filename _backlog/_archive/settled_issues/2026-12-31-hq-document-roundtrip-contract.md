---
status: 已结
opened: 2026-12-31
---

# 推敲：公司与红线的读—改—写往返契约：可逆编辑、显式清空与样例退场

> 立卡：2026-12-31 ｜ 状态：已结 ｜ 类型：Feature ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审，Standards+Spec BLOCKER=0）
>
> **结论/去向**：note — [Note](../../../notes/implemented/feature/2026-12-31-hq-document-roundtrip-contract.md)

**问题与期望结果：** 端点实测发现，同一条原文在「只读投影 → 编辑框 → 写回」三者间不可逆：读态把 `request_signoff` 投影成「高管双签」，编辑框却回到 raw token；编辑保存会按 `line.detail` 重写，把 `**30%**` 的加粗永久抹掉；「启用真实公司」后业务简介露出 `公司身份（部署配置——出厂样例）`；时区可设不可清、业务形态无「未设置」选项。期望形成可验证的 roundtrip 契约：编辑的初值来自可写原片段、不改就保存字节不变、清空是显式可表达的动作、展示投影不因 `isSample` 翻转而漏内部部署文案。

**当前情况：** [研究题名页](../research/ui-e2e-adjustment-audit/README.md) 的 C2/C7/C8/C9 有真实 UI 操作、文件 diff 与截图证据；`line.detail` 在 `parsePolicyLinesWithMeta` 已去粗体，UI 的 `policyDetailDraft` 用它做初值；`submitCompanyEdit` 对空串字段不发 patch；`formatCharterBodyForDisplay` 只在 `isSample=true` 且无正文时隐藏标题骨架。

**下一步：** 先按本卡 What 契约做最小 roundtrip 实验（教程/临时脚本），确认不改保存字节不变、清空能落盘，再实施并补红→绿测试。

## 范围与排除项

- **范围内**：`policy-lines.md` 单行红线的编辑与 CAS 写回；`company.md` 顶层标量（公司名/时区/产品类型）的编辑、清空与 `sample` 退场后的展示；相关 `charter-docs.ts` / `charter-edit.ts` / UI 接线与测试；当前合同与 Note 同 diff。
- **排除项**：不增加通用 Markdown AST 编辑器；不改多行嵌套条款（继续安全退化为源文件 / 找高管商议）；不改 `policy-lines.md` 单一数字事实源；不动 `vendor/dsh/`；不把 404 / 加载态问题并进本卡（各有独立卡）。

## 已知与未决

- 关联决策：`notes/implemented/feature/2026-12-31-company-guardrails-collaboration-ux.md`（P1 极窄 CAS 编辑的取舍）；`notes/implemented/feature/2026-12-31-hq-full-screen-ux.md`（整屏章程与策略面板）。
- 是否把「编辑原文」视作高级原样编辑尚无显式产品裁决；本卡选择：初值=原片段（保留 Markdown），并在表单里明示是原文；读态继续做业务词投影，不能拿展示词回写。

## What 契约

- **Current -> Desired**：有损的 `line.detail` 初值 → 保存抹粗体；读/编辑词面漂移；空串被省略 → 无法清空时区/业务形态；`isSample=false` 时业务简介显示部署注释头。→ 以原片段为编辑初值、保存只改该片段；空值发显式空串/清空语义；非样本空正文同样不显示部署骨架；读态仍用清洁代理词。
- **失败路径 User Stories**：① 用户只打开编辑不改内容点保存 → 文件字节与原行完全一致；② 用户改红线数字但保留粗体 → 只有数字变化，`**`、反引号和空格原样；③ 用户清空时区并保存 → reload 后时区为空且不复活；④ 用户选「未设置 / 沿用默认」的业务形态 → 原值被移除；⑤ 旧文件 CAS 失效 → 不覆盖、显示已有拒绝；⑥ 样例退场后的正文为空 → 不出现「部署配置——出厂样例」。
- **Schema / 硬不变量**：`policy-lines.md` 行片段的 CAS 身份仍是 `expectedRawLine`；`line.detail` 的只读投影不得被拿去回写；`company.md` 顶层空标量是合法清空（不是「没传」）；原先由 `isSample` 控制的展示清理不得依赖样本标记。
- **预约定公开 Seam**：`charter-docs.ts` 的解析/展示纯函数 + `charter-edit.ts` 的 CAS patch；测试入口 `pnpm test tests/lib/company tests/client/ux/company-hq-full-screen-ux.spec.ts`（抓格式丢失、清空不生效、骨架外露）；真实浏览器仅做烟测。
- **Out of Scope**：多维多行条款的完整编辑器；`docs/contracts/client-ui.md` 以外的其他 UI 类；不必要的样式重排。

## 方案与取舍

采用「原片段编辑 + 展示投影只读」的窄模型，不把用户显示词回写进源文件；清空用显式空串 patch（后端已接受，客户端补发）。不另造 full Markdown AST writer。实验先证：未改保存逐字节不变、清空落盘、sample 退场后无部署骨架。

## 事实与读者

- 事实（新增/修改）：`parsePolicyLinesWithMeta` 之外新增 raw detail 取得路径；UI 编辑初值与 `nextDetail` 改从 raw 片段来；空值发送规则；body 展示条件去样本依赖。
- 唯一入口：`packages/company-pack/src/lib/company/charter-docs.ts`（解析/展示）、`charter-edit.ts`（写回）；UI `hq-governance-sections.tsx` 读这些出口。
- 读载体 / 写载体：现有 `/company-charter` CAS RPC 与 `workspaceFiles` 读，不新增 Host 写面。
- 环境坏法：源文件有未声明格式、CRLF、空标量、缺键、截断；重载/切盘；样例与真实公司切换。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm test tests/lib/company/charter-docs.spec.ts tests/lib/company/charter-edit.spec.ts tests/client/ux/company-hq-full-screen-ux.spec.ts` | 编辑初值取原片段；不改保存与原行逐字节相同；改数字保留 `**`；时区/业务形态清空后 write+reload 仍为空；`isSample=false` 且正文只有骨架时展示为空 | 删掉 raw detail 或恢复空值省略即红 |
| `pnpm build:client && pnpm lint && pnpm typecheck` | Client 可构建、lint 与 typecheck 全绿 | 新增 import/字段类型错即红 |
| `pnpm verify` | 全仓门禁（含 `backlog-liveness`、`src-layering`、`content-single-home`）全绿 | 改合同/Note 缺边或跨域引用即红 |

## 落地证据

- 改动面：`packages/company-pack/src/lib/company/charter-docs.ts`、`packages/company-pack/src/client/ux/hq-governance-sections.tsx`、`packages/company-pack/src/client/locales.{zh,en}.ts`、`docs/contracts/client-ui.md`、对应测试与 `notes/implemented/feature/2026-12-31-hq-document-roundtrip-contract.md`。
- 实跑：`pnpm test tests/lib/company/charter-docs.spec.ts tests/lib/company/charter-edit.spec.ts tests/client/ux/company-hq-full-screen-ux.spec.ts`（通过）；`pnpm verify`（ALL PASS）；真窗复验编辑值含 `**tier-A**` 并且保存后 reload 正确（证据见 research 题目录）。

- 共同门禁：`pnpm test` 全量通过；`pnpm verify` ALL PASS；`ui-scene --isolated --audit-layout --slash-check` 与 `--lang en` ALL PASS。

## 关闭条件

- 上述验收全绿、独立盲审 `BLOCKER=0`、`notes/implemented/feature/2026-12-31-hq-document-roundtrip-contract.md` 写成并同变更归档本卡与研究题。
