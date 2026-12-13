# Agent Note: 语言契约覆盖 policy 示例、present deny 回执与三个工具

Status: implemented

> Owns: `packages/company-pack/src/host/prompt/language-policy.ts#languagePolicyText`
> Pin: `tests/host/prompt/language-policy.spec.ts`
> Supersedes: 无

> （2026-12-14）

## 问题

公司语言（`locale.preference`）此前只覆盖 persona 与部分命令回执，三个面仍在破坏它
（BUG-713/714/715）：

1. `language-policy` 把 meta 机器字段举例成中文 `产品类型 / 交付模式 / 编号`，模型照做后
   `/req`、`/delivery` 与 present 闸门把「未声明字段」当旧动议豁免——系统提示词自己给交付闸门
   开了旁路；
2. `prd-gate` 的 deny reason 中英混排（zh 见英文、en 见中文），且 symlink/路径分支回显主机绝对
   路径；
3. `cultivation_propose` 回执恒中文；`quality_loop_verdict_hash` 声明了 `language` 却从不读；
   `subagent_retry` 的 diagnostic 恒中文。

## 决定

1. **policy 只举例 canonical 英文键**：zh/en 两版都写 `productType` / `deliveryMode` / `numbering`
   并说明取值用英文枚举；README 同步。解析器仍只认英文键（不引入双语键，避免第二事实源）。
2. **present deny 全量走 `text(zh, en)`**：`PrdGateDeps` 增加 `text`，`index.ts` 传入公司语言；
   zh/en 各自整句成对。en 面遇到来源串仍含中文（safe-file/校验器）时用中性英文占位，绝不混排；
   回执只给 `.dsh-company/...` 相对路径，不回显主机绝对路径。
3. **三个工具接公司语言**：`cultivation_propose` 的 note 走注入的 `t`；
   `quality_loop_verdict_hash` 描述/回执走 `language.text` 并用 `registerLocalizedRegistration`
   在语言切换时重注册；`subagent_retry` 的 diagnostic 走 `language.text`。
4. **CJK 棘轮为这批成对文案做一次显式上调**：`prd-gate.ts` 28→38、`verdict-hash-tool.ts` 0→15
   （见 `checks/lib/company-static-audit.ts` 的逐条注释）；其余文件靠去重/收敛保持在原预算内。

## 备选方案

- **verdict 工具保持全英文并删掉死 option**：cards 的修复方案允许，但同一公司里 zh 用户会看到英文
  回执，与「工具回执随公司语言」的既有合同冲突；选择真本地化，否。
- **把 en 面也翻译校验器/安全读面的来源串**：那是 lib 校验器的整面 i18n，超出本轮；先用中性英文
  占位保证不混排，留作后续，否。
- **让解析器同时接受中英字段**：会产生第二事实源与半懂状态，且旧盘语义不一致，否。
- **不调 CJK 棘轮、继续拆句**：会为了字节预算牺牲回执可读性；显式上调并注释更诚实，否。

## 后果

- 买到：系统提示词不再教出会让闸门跳过的 meta；present deny 在 zh/en 各自成句且不泄主机路径；
  三个工具的模型可见文本随公司语言，语言切换后新回执跟随。
- 付出：`prd-gate`/`verdict-hash-tool` 的 CJK 预算各上调一次（有注释可追溯）；en 面部分结构错误
  只给中性英文，细节需跑 `/prd check` / `/req check` 看。
- 未覆盖：`delivery-check` / `requirements-check` 等 lib 校验器的 detail 仍是单语（en 面以占位替代）；
  `blockedCompanyText` 的生产不可达分支未改。

## 验证

- 钉住它的检查：`tests/host/prompt/language-policy.spec.ts`（两版都只举例英文键、旧中文示例消失）·
  `tests/host/commands/prd-gate.spec.ts`（en 全英文/zh 全中文、无 `/var/` `/Users/` 前缀）·
  `tests/host/contract/tool-pipeline-testkit.spec.ts`（verdict en 零中文 / zh 有中文）·
  `tests/host/cultivation/cultivation-command.spec.ts` 与 propose guards（注入 `t` 的默认中文路径）。
- 红形态：把 policy 示例改回中文、让 deny reason 绕过 `text`、或删掉工具的 language 读取，对应断言即红。
