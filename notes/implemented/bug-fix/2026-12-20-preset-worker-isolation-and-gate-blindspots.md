# Agent Note: 叶高管子工钉 `worker` 并补齐密钥/配置门禁与 `pre-push` 盲区

Status: implemented

> Owns: `packages/company-pack/presets/vp-sales/agent.cordis.yml`
> Pin: `tests/presets/delegation-composition.spec.ts`
> Supersedes: 无

> （2026-12-20）
> 关联：[delegation-model](../architecture/2026-11-09-presets-delegation-model.md) · 第一轮全仓审计 Batch D（`BUG-813, 816, 831`）。

## 问题

委派最小权限与仓库防回归防线存在三处系统性盲区：

- **4 位叶高管子工绕过最小权限**（`BUG-813`）：`vp-sales`、`cmo`、`coo`、`cfo` 的通用 `tool-subagent` 遗漏 `agentPreset: worker`，子会话继承父高管全权 preset 并绕过 `SUPPORT_DENY` 与 `team-seat-guard`；`delegation-model.ts` 将其标记为 `workerProfile: null` 长期放行。
- **密钥防泄露门禁对真实凭据失明**（`BUG-816`）：`tracked-secrets.ts` 与 `g-a2-secret-scan.ts` 的前缀边界排除 `_` 与 camelCase，强制引号且缺已知前缀/Bearer/PEM 规则，真实环境变量（`DEEPSEEK_API_KEY`、`DSH_HUB_ADMIN_TOKEN`、`DSH_HUB_TOKEN_*`、`COMPANY_HUB_TOKEN`、`hubToken`）、无引号 `.env`/YAML 与非 `content/` 私钥均零命中。
- **配置门禁与 `pre-push` 分派失明**（`BUG-831`）：`preset-required-config.ts` 手搓行正则不认 `Config extends ...`（漏掉 `@deepseek-ai/dsh-tool-subagent` 等插件），跳过 5 个 support preset 与 `cordis.patch.yml` 及缺 `config:` 行；`planPrePush` 对 `tools/` 与 `checks/` 未调度 `typecheck` 及部署/开发属主单测。

## 决定

1. **全高管通用子工统一钉 `worker`**（`BUG-813`）：在 `vp-sales`、`cmo`、`coo`、`cfo` 的 `tool-subagent` 行显式补齐 `agentPreset: worker`，同步更新 `delegation-model.ts` 的 `leafExecutiveCapabilities()` 与 `delegation-composition.spec.ts` / `delegation-model.spec.ts`。
2. **统一扩展真实凭据检测并收紧模板/表达式豁免**（`BUG-816`）：`tracked-secrets.ts` 扩展前后缀环境变量、camelCase（含可选前缀 `_` 与后缀/编号）、JSON/YAML 引号键、YAML 列表/内联 `env`/flow-map 与同行多赋值（放宽 `UNQUOTED_ASSIGN_RE` 左边界并在跳过匹配时回退 `lastIndex`）、尾部 `,;}` 与无引号特殊字符赋值、高熵 `Bearer`、已知前缀（`sk-`/`AKIA`/`ghp_`/`github_pat_`/`xox*-`/`AIza`，跳过熵值下限且不受子串占位词抑制）与 PEM 私钥头。`_ENV`/`Env` 仅放行纯字母下划线环境变量名；正则键仅放行含元字符且无高熵长串（含 `-`/`_`）的 `/.../` 字面量；占位豁免限定于封闭占位词集合（`/i`）；点号引用与 `process.env[...]` 逐段校验长度/熵（拦截无引号 JWT 与字母开头 `process.env[<hex>]`）；变量替换仅放行无回退值的 `${VAR}` / `${VAR:-}` / `${VAR:?msg}`（禁止 `:-val`/`:=`/`:+`、引号内尾部拼接及含高熵串的报错文本）；调用表达式豁免检查实参并仅放行空数组 `.toEqual([])`/`.toBe([])` 断言尾巴，拒绝包含高熵非引用实参的调用（如 `readEnvValue(<b62>)`、`Buffer.from("<hex>")`、`MyPass(<hex>)`、`getToken().toEqual("<hex>")`）。`ALLOWED_VALUES` 仅增记归档卡 `BUG-827` 中的常量占位 `OTHER_COMPANY_LEDGER`。同步扩展 `g-a2-secret-scan.ts` 并登记 `MANIFEST.json` 差异与新指纹。仓库内合成测试字面量改为拼接，夹具改为变量/占位名。
3. **配置门禁切真 YAML + `extends` + Schemastery 默认值过滤，补齐 `pre-push` 分派**（`BUG-831`）：`preset-required-config.ts` 改用共享 `loadCordisYaml` / `flattenCordisRows`，递归展开 `Config extends` 与 `Omit<>`，按源码 Schemastery `Config` 排除显式带 `.default(` 的字段（避免误报 `tool-present.maxFiles`），覆盖全部 6 高管、5 support preset 与 `cordis.patch.yml` 的 `- insert:` 行及缺 `config:` 必填行；`asset-lanes.ts` 对 `tools/`/`checks/` 的 TS 文件调度 `typecheck` 并映射 `tools/deploy/` 与 `tools/dev/{team,hub-backup,window,company}.ts` 到属主单测。

## 备选方案

- **将 `provider.ts` / `lease.spec.ts` / `team.spec.ts` 命中直接塞进 `ALLOWED_VALUES`**：被否——会掩盖环境变量名常数与测试夹具的区别；`_ENV` 键名后缀属于结构性非密常数字段，测试夹具则通过变量抽离与占位名消除字面量命中。
- **在 `tracked-secrets.ts` 中对已知前缀 `sk-` 继续保留熵值下限**：被否——会导致 `BUG-816` 的重复字符 `sk-aaa...` 合成样本漏检，与 `g-a2-secret-scan.ts` 行为不一致。
- **保留手写行正则仅给 `preset-required-config.ts` 补 `extends`**：被否——违背 `gate-change-definition` 禁用裸 YAML 正则纪律，且仍会误吞多行标量并漏掉缺 `config:` 的必填行。

## 后果

- 买到：全部非 CEO 高管派出的通用子工均受 `worker` 最小权限约束；真实环境变量/无引号 `.env`/Bearer/已知前缀/非 `content/` 私钥会被静态门禁即时拦截；`preset-required-config` 覆盖完整组合面且 `pre-push` 覆盖 `tools/`/`checks/` 类型与属主单测。
- 付出：`MANIFEST.json` 增加 `g-a2-secret-scan.ts` 差异条目；`tests/checks/gates-negative.test.ts` 与相关 spec 增加了负例夹具。
- 未覆盖：跨节点真模型运行态委派行为与容器内 `g-a2` 全仓扫描不在本批 keyless 范围；部署、TLS、轮换与备份/恢复问题由 Batch E 收口。
- 不改变：`vendor/dsh/` 零字节；`vp-eng` 既有的 `worker` / `worker-orchestrator` 白名单不变；`ceo` 无通用 `subagent` 行。

## 验证

- `tests/presets/delegation-composition.spec.ts` 与 `tests/presets/delegation-model.spec.ts`：钉死全部带通用 `subagent` 的高管 preset 必须配置 `agentPreset: worker`。
- `tests/repo/security/tracked-secrets.spec.ts` 与 `tests/checks/gates-negative.test.ts`：钉死前后缀/camelCase、无引号 `.env`/YAML、低熵 `sk-`、Bearer 与非 `content/` PEM 私钥真红，及安全占位/键名后缀豁免。
- `tests/checks/gates-negative.test.ts` 与 `tests/repo/budget/asset-lanes.spec.ts`：钉死 `tool-subagent` `extends`、support preset、整块缺 `config:`、缺 preset 文件不崩，以及 `tools/`/`checks/` 的 `typecheck` 与属主 spec 分派。
- 真挂载 `checks/lanes/preset.entry.ts` 与 `pnpm verify`（`tracked-secrets`、`security-scan`、`preset-required-config`、`surface-coverage`）负责最终验收。
