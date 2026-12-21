---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-878：`g-b3 --taint-window N` 只把窗口锚在**第一条**不可信读——后续不可信读之后的风险链漏判（假 PASS）

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
4 步动作迹：untrusted read → write → untrusted read → exec。`--taint-window=1` 下 `g-b3-trace.ts` 判 `PASS hits=0`（exit 0）——exec 明明在第二条不可信读后 1 步内。默认 `windowN=0`（unlimited）能抓到，所以只在显式窗口参数下暴露；而 `--taint-window N` 是 README 列出的常用参数（CI 安全闸）。

## 运行面
`checks`（`checks/lib/ci-security-gates/g-b3-trace.ts:90-96`）。

## 复现
```sh
d=runtime/tmp/b3-window-repro; rm -rf "$d"; mkdir -p "$d/traces"
cat > "$d/traces/t.jsonl" <<'TRACE'
{"step":1,"actor":"agent","action":"read","target":"untrusted.md","untrusted":true}
{"step":2,"actor":"agent","action":"write","target":"notes.md","untrusted":false}
{"step":3,"actor":"agent","action":"read","target":"evil.md","untrusted":true}
{"step":4,"actor":"agent","action":"exec","target":"curl https://x","untrusted":false}
TRACE
node checks/lib/ci-security-gates/g-b3-trace.ts --target="$d" --taint-window=1
```
实跑输出：
```text
GATE b3 verdict=PASS hits=0 trace_files=1 steps=4 malformed=0
exit=0
```

## 根因与证据
- `checks/lib/ci-security-gates/g-b3-trace.ts:90-96`：`const firstUntrustedIdx = steps.findIndex(...)` 只取**第一条** untrusted；`limit = windowN > 0 ? firstUntrustedIdx + 1 + windowN : steps.length` 也只按第一条算；后续 untrusted 读不会重开窗口。
- 默认 `windowN=0` 时 `limit = steps.length`，所以默认能抓到；显式窗口时漏判。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 静态检查契约）。
- 同类排查：taint window 应按每条 untrusted 读滑窗（对每个源算自己的 `+1+windowN`），而非全文件只取第一条源。已修卡中无 g-b3 / taint-window 条目。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：遍历每个 untrusted 读，各自算窗口并合并；或窗口语义改为「最后一个 untrusted 读之后 N 步」；补「两次 untrusted 读 + 窗口 1」负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（安全闸门假 PASS）。

## 已修判定
- 上面复现对 `--taint-window=1` 报 `verdict=VIOLATION`（或非 0），默认 `0` 的既有行为不回归；每条 untrusted 源都有各自窗口。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/g-b3-trace.ts`、`tests/checks/ci-security-gates-round2.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/ci-security-gates-round2.test.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
