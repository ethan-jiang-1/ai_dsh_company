---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-848：密钥门禁漏带类型 TS 常量、驼峰角色后缀、YAML 块标量、多 `Bearer` 行与 Basic/query URL

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`BUG-816` 之后，三大密钥扫描门禁（`tracked-secrets`、`g-a2-secret-scan`、`tracked-token`）仍对五类常见真实凭据写法完全失明（实测 0 命中）：
1. 带 TypeScript 类型注解的声明（如 `const fooToken: string = ...`、`private readonly apiKey: string = ...`）；
2. 未列入硬编码 17 词表的驼峰/中划线角色后缀（如 `hubTokenCeo`、`adminSecretLive`、`nodeTokenBackup`、`admin-api-key-ceo`）；
3. YAML 多行块标量（`KEY: |\n  ...` 与 `KEY: >-\n  ...`）；
4. 同行多 `Bearer` 短路（`BEARER_RE.exec(line)` 只执行一次，前面出现占位符 `Bearer` 就跳过后面的真令牌）；
5. 非 `?token=` URL 与 HTTP 认证头（Basic-auth URL、`?api_key=`、`?access_token=`、`Authorization: Basic`、`Cookie: dsh-auth-...=`）。
另 `checks/gates/tracked-secrets.ts:25` 对含 NUL 字节的 UTF-16 `.env` 与 `>2MB` 大文件静默跳过。

## 运行面
`tooling` / `checks`（`checks/lib/tracked-secrets.ts`、`checks/gates/tracked-secrets.ts`、`checks/lib/ci-security-gates/g-a2-secret-scan.ts`、`checks/lib/tracked-token.ts`）。

## 复现
用程序动态拼接假高熵值（不在测试命令里写静态凭据字面量）直测 `findSecretAssignments` 与 `findTokenUrls`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { findSecretAssignments } from './checks/lib/tracked-secrets.ts'
import { findTokenUrls } from './checks/lib/tracked-token.ts'
const s = 'a1b2c3d4'.repeat(4)
const lines = [
  `const hubToken: string = "${s}"`,
  `const hubTokenCeo = "${s}"`,
  `SOME_KEY: |\n  ${s}`,
  `Authorization: Bearer example-placeholder-value-1234 ; Authorization: Bearer ${s}`,
].join('\n')
const urls = `https://admin:${s}@hub.example.com/api\nhttps://hub.example.com/?api_key=${s}`
console.log({ secrets: findSecretAssignments(lines).length, urls: findTokenUrls(urls).length })
EOF
```
实跑结果：带类型 TS / 驼峰 `hubTokenCeo` / YAML 块标量 / 双 `Bearer` 行 → `0`；Basic-auth + `?api_key=` URL → `0`。

## 根因与证据
- `checks/lib/tracked-secrets.ts:9-24`：`KEY_PART` 硬编码有限后缀枚举且不含 `Ceo`/`Cfo`/`Cmo`/`Coo`/`Sales`/`Eng`/`Live`/`Backup` 与中划线后缀；`QUOTED_ASSIGN_RE` 紧接键名强制要求 `[:=]`，无法匹配 TS 类型注解 `: string =` 或 YAML 块标量下一行。
- `checks/lib/tracked-secrets.ts:239-247`：`BEARER_RE.exec(line)` 仅匹配首个 `Bearer`（未用 `while` 循环），占位值命中即跳过整行。
- `checks/lib/tracked-secrets.ts:253-274` 与 `checks/lib/ci-security-gates/g-a2-secret-scan.ts:71-78`：同源 `[:=]` 正则盲区。
- `checks/lib/tracked-token.ts:11`：`TOKEN_URL` 仅匹配 `[?&]token=`，漏 Basic-auth URL 与 `api_key`/`access_token` 等常见查询参数。
- `checks/gates/tracked-secrets.ts:25`：`buffer.includes(0)` 跳过 UTF-16 `.env`；`MAX_BYTES = 2MB` 跳过大转储文本。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（静态安全门禁契约 / 负例防绕过）。
- 同类排查：直接绕过 `BUG-816`（`967ded40`）；`tracked-secrets.ts` 与 `g-a2-secret-scan.ts` 各自维护一套赋值正则，需收拢共享扫描规则。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：扩充 `KEY_PART` 支持任意合法驼峰/中划线角色后缀与 TS 类型注解；增加 YAML 块标量跨行值识别；将 `BEARER_RE` 改为全行循环并补 `Authorization: Basic` 与 `Cookie: dsh-auth-*`/`dsh-remote-*` 检测；扩充 `tracked-token.ts` 覆盖 URL userinfo 与常见凭据查询键；为 UTF-16 BOM 与大文本加显式检查或告警；用程序化构造假高熵串补红→绿单测。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（真实凭据可直接穿透 `pnpm verify` 进仓）。

## 已修判定
- 上述 5 类写法及 UTF-16 `.env`（均以程序动态拼接的测试值构造）全部被 `tracked-secrets`、`g-a2-secret-scan` 或 `tracked-token` 检出拦截；
- 既有仓库全量 `pnpm verify` 零误报通过。

## 修复证据

- 改动面：`checks/lib/tracked-secrets.ts`、`checks/lib/tracked-token.ts`、`checks/lib/ci-security-gates/g-a2-secret-scan.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/repo/security/tracked-secrets.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/repo/security/tracked-secrets.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
