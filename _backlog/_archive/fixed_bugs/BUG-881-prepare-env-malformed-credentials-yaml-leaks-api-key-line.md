---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-881：`prepare-env` 的 `parse(credentials)` 无 try/catch——malformed credentials 的 YAMLParseError 把含 API key 的源行原样打到 stderr

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
`tools/deploy/prepare-env.ts:25` 对 `runtime/harness-home/.credentials.yaml` 直接 `parse(readFileSync(...))`，无 try/catch。YAML 稍有损坏（缩进错 / 重复 key）时 `yaml` 的 `YAMLParseError` 消息自带出错行上下文，未捕获异常直出 stderr，**含 `DEEPSEEK_API_KEY: sk-…` 整行**。`rotate-seats` 对同一文件已用 `parseDocument` + `describeYamlError` 脱敏（`tools/lib/dev/rotate-seats.ts:253-257`），prepare-env 漏了。

## 运行面
`deploy`（`tools/deploy/prepare-env.ts:25`；入口 `pnpm exec tsx tools/deploy/prepare-env.ts`）。

## 复现
同一条 `yaml` 解析路径（`prepare-env.ts:25` 的 `parse(readFileSync(credentials,'utf8'))` 无 catch）：
```sh
node --import tsx/esm --input-type=module -e "import {parse} from 'yaml'; const k='sk-'+'FAKE-SECRET-LEAK-98765'; try { parse('refs:\n  DEEPSEEK_API_KEY: '+k+'\n bad_indent: x\n') } catch (e) { console.log(e.message) }"
```
实跑输出（`sk-` 前缀的完整假 key 已在此处缩写，避免被凭据扫描误报）：
```text
All mapping items must start at the same column at line 3, column 1:

  DEEPSEEK_API_KEY: sk-FAKE…（完整假 key 略）
 bad_indent: x
^

```
（`runtime/tmp/wave2-deploy/repro` 的忠实副本里跑真实 prepare-env 得到同一 stderr 与 `exit=1`；输出中直接含该假 API key 的完整一行。）

## 根因与证据
- `tools/deploy/prepare-env.ts:22-28`：`deepSeekKey()` 第 25 行 `const parsed = parse(readFileSync(credentials, 'utf8'))` 没有 try/catch；异常向上冒泡到 `main` 顶层 → Node 打印整段 `YAMLParseError`。
- 对照 `tools/lib/dev/rotate-seats.ts:253-257`：同文件解析用 `parseDocument(raw, { prettyErrors: true, uniqueKeys: true })` 并 `describeYamlError`（只输出 code/line/col），不泄露内容。
- `yaml@2.9.1` 的 `YAMLParseError` message 自带 source 片段（见实跑输出）。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 契约）与凭据脱敏面。
- 同类排查：全仓 `parse(readFileSync(` 对 credentials 的调用；`BUG-865` 只修了空 YAML 的 TypeError/null（`parsed === null || typeof !== object`），未覆盖 malformed 抛错泄露。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`deepSeekKey()` 的 `parse` 包 try/catch，失败只报 `credentials yaml invalid (no content shown)` 并走空 key 分支；或复用 rotate-seats 的 `parseDocument + describeYamlError` 脱敏。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（凭据明文进 stderr / 日志）。

## 已修判定
- 同样 malformed credentials 下 prepare-env 不再把 `sk-…` 行打到 stderr（只给无内容错误）；正常 credentials 的 key 仍能读出且不打印；
- 空 YAML / 无 `refs` 的既有分支不回归。

## 修复证据

- 改动面：`tools/deploy/prepare-env.ts`、`tools/lib/dev/rotate-seats.ts`、`tests/tools/deploy-assets.spec.ts`
- 红：修复前 `pnpm test tests/tools/deploy-assets.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
