---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-920：company-node-certification 的 readApiKey 直接 parse(credentials) 无 try/catch——malformed YAML 把含 API key 的源行打到 stderr（BUG-881 同类）

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 76c86465470eb2a8ca2759e7708ba0d289493c73

## 症状
`tools/dev/company-node-certification.ts:181` 对 `runtime/harness-home/.credentials.yaml` 直接 `parse(readFileSync(file, 'utf8'))`，无 try/catch。YAML 稍有损坏（缩进错 / 重复 key）时 `yaml` 的 YAMLParseError 消息自带出错行上下文，未捕获异常直出 stderr，**含 `DEEPSEEK_API_KEY: sk-…` 整行**。BUG-881 修了 prepare-env 与 rotate-seats 的同一路径，漏了这里。

## 运行面
`tooling`（`tools/dev/company-node-certification.ts:177-185`；入口 `pnpm exec tsx tools/dev/company-node-certification.ts --confirm-real-key`）。

## 复现
```sh
node --import tsx/esm --input-type=module -e "import {parse} from 'yaml'; const k='sk-'+'FAKE-SECRET-LEAK-98765'; try { parse('refs:\n  DEEPSEEK_API_KEY: '+k+'\n bad_indent: x\n') } catch (e) { console.log(e.message) }"
```
实跑输出：
```text
All mapping items must start at the same column at line 3, column 1:

  DEEPSEEK_API_KEY: sk-FAKE…（完整假 key 略）
 bad_indent: x
^
```

## 根因与证据
- `tools/dev/company-node-certification.ts:177-185` 的 `readApiKey()`：`const parsed = parse(readFileSync(file, 'utf8')) as ...`（:181）没有 try/catch；异常向上冒泡到顶层 → Node 打印整段 `YAMLParseError`。
- 对照 BUG-881 的修法：`tools/deploy/prepare-env.ts:26` 已改走 `deepSeekApiKeyFromCredentialsText`（try/catch，返回空串）；`tools/lib/dev/rotate-seats.ts:252` 用 `parseDocument` + `describeYamlError` 脱敏。
- `yaml@2.9.1` 的 `YAMLParseError.message` 自带 source 片段（见实跑输出）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与凭据脱敏面。

- 同类排查：全仓 credentials 的 `parse(` 调用只剩这一处（`grep -rn "credentials.yaml" tools` + `parse(readFileSync`）；BUG-881 的修复只覆盖 prepare-env/rotate-seats。该工具是 manual（需 `--confirm-real-key`），但输出照旧进终端/CI 日志。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`readApiKey` 复用 `deepSeekApiKeyFromCredentialsText` 的 try/catch（或 parseDocument + describeYamlError），malformed 只报无内容的错误；补「malformed credentials 不输出 sk- 行」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述 malformed credentials 下不再把 `sk-…` 行打到 stderr（只给无内容错误）；正常 credentials 的 key 仍能读出且不打印。

## 修复证据

- 改动面：`tools/dev/company-node-certification.ts`、`tests/tools/deploy-assets.spec.ts`
- 红：修复前 `pnpm test tests/tools/deploy-assets.spec.ts` 的 BUG-920 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/deploy-assets.spec.ts` 通过（绿）。
- 提交：commit 76c86465470eb2a8ca2759e7708ba0d289493c73
