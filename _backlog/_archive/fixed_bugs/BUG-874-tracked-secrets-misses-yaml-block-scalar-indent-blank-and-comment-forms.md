---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-874：`tracked-secrets` 的 YAML 块标量仍漏 `|2` 显式缩进 / 空首行 / 行尾注释三种合法写法

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
YAML 块标量里藏的高熵凭据，`findSecretAssignments` 对三种合法写法返回 0：`API_TOKEN: |2`（显式缩进指示符）、`API_TOKEN: |` 后先一个空行再给内容、`API_TOKEN: | # secret`（行尾注释）。普通 `API_TOKEN: |` 才命中。`tracked-secrets` / `security-scan` 的 YAML 块扫描因此仍可被绕过（真实仓库里 `|2`、注释、空行都常见）。

## 运行面
`checks`（`checks/lib/tracked-secrets.ts`、`checks/lib/ci-security-gates/g-a2-secret-scan.ts` 同源正则）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { findSecretAssignments } from './checks/lib/tracked-secrets.ts'
const s = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6'
const v = {
  plainBlock: `API_TOKEN: |\n  ${s}\n`,
  explicitIndent: `API_TOKEN: |2\n  ${s}\n`,
  blankFirst: `API_TOKEN: |\n\n  ${s}\n`,
  commentAfter: `API_TOKEN: | # secret\n  ${s}\n`,
}
for (const [k, t] of Object.entries(v)) console.log(k, findSecretAssignments(t).length)
EOF
```
实跑输出：
```text
plainBlock 1
explicitIndent 0
blankFirst 0
commentAfter 0
```

## 根因与证据
- `checks/lib/tracked-secrets.ts:24-27`：`BLOCK_SCALAR_HEADER_RE` 要求整行以 `[|>][-+]?\s*$` 结束——不接受 YAML 缩进指示符（`|2`、`|1-`）与行尾注释（`| # ...`）。
- `:237-247`：命中头后只读 `lines[index + 1]`（下一行）并 trim——块标量首行是空行时拿到 `''` 直接放过，也不看后续缩进内容。
- 普通 `KEY: |` 紧邻下一行的裸块标量在 `BUG-848` 已修，这三种变体未覆盖。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 静态检查契约）与 `#13`（凭据扫描）。
- 同类排查：`|2-`、`>+ # comment`、块标量前有空行等变体同漏；`checks/lib/ci-security-gates/g-a2-secret-scan.ts` 的同类正则也值得复核。`BUG-848` 只修了 `KEY: |` / `KEY: >-` 紧邻下一行；`BUG-816` 是更早一轮。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`BLOCK_SCALAR_HEADER_RE` 允许 `[|>][-+]?\d*` 与行尾 `#` 注释；头后跳过空行并取第一条非空缩进行（或扫描整个缩进块）；同步 g-a2 的同类正则；补这三种变体负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（凭据扫描门禁漏检）。

## 已修判定
- 上面复现四种写法都返回 ≥1；`plainBlock` 既有命中不回归；
- g-a2 同源扫描对同一组输入也命中；不误伤普通 YAML 文本块。

## 修复证据

- 改动面：`checks/lib/tracked-secrets.ts`、`tests/repo/security/tracked-secrets.spec.ts`
- 红：修复前 `pnpm test tests/repo/security/tracked-secrets.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/repo/security/tracked-secrets.spec.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
