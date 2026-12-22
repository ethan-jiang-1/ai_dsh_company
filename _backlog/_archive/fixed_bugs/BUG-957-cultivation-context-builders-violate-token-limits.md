---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-957：培养上下文引用构建器未裁剪/清洗 label 与 role，触发 encodeContextToken 拒收

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（175ea0ef）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation client 263/30 passed 与 typecheck 绿
>
> **留痕**：commit 175ea0ef

## 症状
当会话标题 >200 码点或含换行/控制字符、或子代理目录名 >40 码点时，用户无需手输任何非法内容，提交直接被 `encodeContextToken` 拒收。

## 运行面
client（``（L）；`client/cultivation/CultivationCompose.tsx:86-91,206-218`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch2.ts
# 输出：
# B2 encodeContextToken label 201: { ok: false, problem: 'label 长度须在 0–200 码点' }
# B2 encodeContextToken label newline: { ok: false, problem: 'label 不能含控制字符' }
# B2 encodeContextToken role 41: { ok: false, problem: 'role 长度须在 0–40 码点' }
```

## 根因与证据
Client 构建器原样把 `displayTitle`/`title`、`subagentCatalog[].name`、`row.slug`、`intent.filePath` 放进 `ref.label`/`ref.role`，未按 `lib/cultivation/cultivation-context.ts:24-28,166-175` 的限制清洗与裁剪。

## 失败类与同类排查
Printer↔Parser 契约漂移（RE-51 Ch.03）。

## 修复方案与范围
在共享辅助函数里统一去除控制字符并按码点上限裁剪 `label`(200) / `role`(40)。

## 已修判定
超长/含控制字符的标题与角色名构造的引用可通过 `encodeContextToken`。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-context-data.ts`、`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` BUG-957 超长/控制字符触发 encodeContextToken 拒收
- 绿：清洗与裁剪 label/role 后 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` 绿
- 提交：commit 175ea0ef
