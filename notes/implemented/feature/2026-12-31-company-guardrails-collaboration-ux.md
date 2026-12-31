# Agent Note: 公司与红线协作分层、角色只读联动与 `/company-charter` 极窄 CAS 读写

Status: implemented

> Owns: `packages/company-pack/src/host/run-bundle/charter-rpc.ts#registerCharterRpc`
> Pin: `tests/host/run-bundle/charter-rpc.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-31-hq-full-screen-ux.md（底牌与红线页命名、重复原文件动作、悬停隐身调整按钮与底部常展开策略面板的决定；12-31 左栏热冷分层、档案室原位阅卷、总部直派与角色工位框架继续有效）

> 2026-12-31；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。

## 问题

2026-12-31 现场走查暴露「底牌与红线」页存在四类结构性失真：其一，公司身份、跨角色联签红线、单职能护栏与本工作区运行策略混堆一屏，左栏页头与卡片叠出重复的「打开原文件」与「让 CEO 协助更新」，并把给部署维护者看的 `>` 哈希注释裸露给业务负责人；其二，红线条目依赖悬停显形且全部路由给 CEO，而角色页又在 `locales.zh.ts` 硬编码具体折扣红线导致双源漂移；其三，`StrategyPanel` 常展开占据首屏底部且因缺 `box-sizing: border-box` 出现横向溢出，未覆盖态的「自动/不设限」亦与公司默认业务形态撞车；其四，零会话时进入本页吃闭门羹，且修改公司名或常规单行红线数字缺乏安全页内直改闭环。

## 决定

1. **入口正名与单源双面协作分层（P0）**：左栏及页面正式定名「公司与红线 / Company & Redlines」（底层 `panelId` 与 `data-hq-space="charter"` 不变）。`policy-lines.md` 保持全公司唯一数字真相源不拆文件；`lib/company/charter-docs.ts` 以零 HTML 注释方式从可见正文派生执行力度（`signoff` 双签审批卡 / `cosign` 书面会签 / `guardrail` 职能护栏，显式剔除否定式 `no request_signoff` / `不发起 request_signoff`）与共守高管数组 `roles: RoleId[]`（`SRE` 归口 `vp-eng`，无匹配归「全公司通用」）。本页据此分为「全公司审批门禁」与「各职能护栏与上限」两组，常驻按主责高管定向商议按钮并可点角色芯片直达该高管专页；`HqRoleInlineProfile` 只读投影同源公司红线，同时删除 `locales.zh.ts` 硬编码折扣字面量。
2. **动作去重、页内只读预览与策略降级折叠（P0）**：原三处重复打开文件按钮收敛为页头唯一「查看源文件 ▾」菜单与页内只读预览抽屉（`HqSourcePreviewDrawer`，支持 `Escape` 关闭与 opt-in 打开右侧工作区）；`formatCharterBodyForDisplay` 自动过滤部署/哈希运维注释。`StrategyPanel` 保留唯一宿主以保活 `StrategyButton` 回跳链，但降级为底部单行可折叠「本工作区运行覆盖」抽屉（进页主动预读 `startup.json` 显示真实摘要或加载态，`hqFocus` 深链自动展开），未覆盖明示「沿用公司默认（<值>）」，并补齐 `box-sizing: border-box` 消除横向溢出。
3. **Host `/company-charter` RPC 与极窄 CAS 原位直改（P1）**：新增 `host/run-bundle/charter-rpc.ts` 经 `ctx.inject(['connection', 'webServer'], ...)` 挂载 `/company-charter`（owner 鉴权 + 仅允许已登记安全公司盘 + 共享 `CHARTER_READ_LIMIT` / `POLICY_LINES_READ_LIMIT`），提供零会话按盘只读 `read`、以及两项极窄 fail-closed 写回（均经 `writeCompanyAtomic(..., { lang: 'en' })` 落盘并登记 `checks/lib/carrier-registry.ts`）：
   - `patch-identity`：`lib/company/charter-edit.ts#patchCompanyIdentityScalars` 原位替换 `company.md` 顶层标量（`company`/`productType`/`timeZone`）并自动清除 `sample: true`，逐字节保留正文与注释；
   - `patch-policy`：`patchPolicyLineCas` 仅允许无缩进子细则的单行顶格条目按原行 `expectedRawLine` 严格 CAS 替换，强校验目标行加粗标签与 `input.label` 一致并执行单行+全文双回环校验；多行嵌套细则标为复杂条款安全退化至源文件/高管商议。
   - Client 侧在 `register-s3-ux.ts` 每次调用实时解析 `connection.rpc`、拦截传输异常并按错误码双语本地化，编辑表单以 `try/finally` + `scopeEpochRef` 防止传输失败锁死或跨盘串写。

## 备选方案

- **在 `policy-lines.md` 中写入 `<!-- @owners=cfo,ceo -->` 机器注释标注角色**：人手编辑极易拼错或删掉，沦为第二套与正文脱节的元数据；改用零注释可见词派生并在无匹配时诚实回退「全公司通用」更抗腐烂。
- **构建通用 Markdown AST 双向编辑器直改整个 `company.md` 与 `policy-lines.md`**：会破坏用户手写注释、空行排版与多行嵌套条款（如 `Service bonus`），维护成本高且易误损正文；收敛为极窄顶层标量替换与单行 verbatim CAS 写回，复杂条款显式 fail-closed 退化。
- **彻底把 `StrategyPanel` 从本页删除**：`company-hq.tsx` 是其唯一宿主且会话 composer 的 `StrategyButton` 深链直指此处，直接删除会打断既有回跳链；改为底部可折叠「本工作区运行覆盖」抽屉既让位首屏又保活回跳。
- **仅 `ctx.inject(['connection'], ...)` 挂载 Host RPC**：真实 DSH 中 `connection` 常先于 `webServer` 就绪，`connection.rpc.handle` 无 `webServer` 会直接抛错导致通道静默失挂；必须对齐上游依赖 `['connection', 'webServer']`。

## 后果

- 买到：公司事实、硬红线、职能护栏与工作区覆盖四层职责清清楚楚，角色页与公司红线零复制同源同步，零会话也可立即查阅与配置公司档案，常规改数在页内经 CAS 安全落盘且零改动 `vendor/dsh/`。
- 付出：`charter-docs.ts` 对自定义红线的角色归属采用关键词启发式派生，未点名高管的自定义条目归入「全公司通用」并默认路由 CEO 商议；复杂多行条款仍需通过「查看源文件」或高管对话修订；`registerCharterRpc` 依赖 Host 同时存在 `connection` 与 `webServer`（纯 CLI 无 WebServer 场景不挂载，符合预期）。

## 验证

- [`tests/lib/company/charter-docs.spec.ts`](../../../tests/lib/company/charter-docs.spec.ts) 与 [`tests/lib/company/charter-edit.spec.ts`](../../../tests/lib/company/charter-edit.spec.ts)：守卫运维注释过滤、否定式 `request_signoff` 分类、多角色派生、标量原位替换保注释、单行 CAS 冲突拒覆写、跨标签伪造复杂条款拦截与超长规则单行回环校验；破坏任一不变量即红。
- [`tests/host/run-bundle/charter-rpc.spec.ts`](../../../tests/host/run-bundle/charter-rpc.spec.ts)：守卫真实 Cordis `Context` 等待 `['connection', 'webServer']` 组合顺序与 `dispose` 清理、owner 与公司盘白名单、symlink 越界防护、写闸/损坏 `bundle.json` 拒写及 EN 零中文泄漏；漏 `webServer` 依赖或绕过安全根即红。
- [`tests/client/ux/company-hq-full-screen-ux.spec.ts`](../../../tests/client/ux/company-hq-full-screen-ux.spec.ts) 与 [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：守卫动作去重、页内预览抽屉与 `Escape` 关闭、定向高管商议、角色芯片跳转及只读红线联动、`locales.zh.ts` 零硬编码折扣、零会话直读、传输异常解锁、折叠态预读 `startup.json` 及英文零 CJK 泄漏。
- 真实浏览器双语走查（`checks/lanes/ui-scene.entry.ts --isolated --audit-layout --slash-check` 与 `--lang en`）：守卫真页面「公司与红线 / Company & Redlines」渲染、零横向溢出、对比度达标与英文无中文残留。
