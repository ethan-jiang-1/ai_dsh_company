# Agent Note: Gate 零裁决 fail-closed、partial 发布态与 inline 豁免统一登记

Status: implemented

> Owns: `checks/run-gates.ts#GateSelectionResult.noVerdict`
> Pin: `tests/checks/verify-cli.test.ts`
> Supersedes: 无

## 问题

只读体检发现防线自身的三个盲区：

1. `runGateSelection` 只比较 `failures` 增量。任一 gate 的 `run()` 早退、变成空壳或只在条件分支里发声时，`failures.length===0` 仍会汇总成 `verify: ALL PASS`；`gate-wiring` 只查接线与注释，不查该门是否真的裁决。
2. `_dist` 已有 tarball 但缺 `release-manifest.json` 时，`dist-freshness` 以「未做发布准备」skip；旧交付物因此绕过「与当前源码同代」检查。
3. 16 条 gate-local inline 豁免（`AUTO_ALLOW` / timeout / tests allow / archive README / flake skip）没有 reason、到期日或审批人，短视修改者可直接加一行静音。另有 3 个目录级 portability 前缀同样未登记。
4. Plan Mode / 新根目录先商定 / 禁 `git clean -x` 三条常驻规则只有散文，没有规则↔强制器台账。
5. 同源连续两次 `release --prepare` 的 tarball sha 不同：`meta.stylesheets` 按并行 CSS load 的 Map 插入序输出。
6. `coverage:ratchet` 的 60s 单测超时在覆盖率 instrumentation 下误杀重用例；hub-docs 的 3s/5s 轮询在满载下也偏短。

同轮还发现活动文档硬编码的 unknown-cast 计数已从 59 漂到 44；Eval 考场词表没有覆盖 `candidate/judge/score/test` 的考场搭配（直接禁裸词会误伤 `integrity test` 这类正常业务文本）。

## 决定

1. **Gate 必须发声**：`runGateSelection` 现在接收 `verdictCount`，记录没有产出 PASS/FAIL/SKIP/WARN 的 gate，并把它计入 failed；主流程对每个零裁决 gate 追加可读失败并给 `--only <id>` 复跑提示。`verdictCount` 由 runner 的四个输出函数同一处递增，不建第二本账。新增单测证明空壳 gate 不再是全绿。
2. **`_dist` partial 必红**：没有 manifest 但 `_dist` 存在 `.tgz` / `.tgz.sha256` 时，`dist-freshness` 直接 fail 并指向 `pnpm release --prepare`；fresh clone 只有 tracked 安装手册、没有 tgz，仍保持 skip，避免误杀 CI。
3. **Inline 豁免统一登记**：新增 `tools/lib/core/inline-exemption-registry.ts`，19 条（16 条原 inline + 3 条目录前缀）逐条带 reason/expiresAt/approver 和分组 ceiling；原 gate 只消费值。`debt-ceiling.spec.ts` 校验组集合、ceiling、到期字段与去重，任何新增必须显式改 registry。
4. **文档只留唯一家**：删除 `packages/company-pack/AGENTS.md` 的「现 59 个」，计数指向 baseline JSON；client 的 PENDING 注释改为指向已存在的 host `client-readiness` 诊断，不再把缺席描述成无声。
5. **Eval 词表只拦考场搭配**：在 `behavior-eval-corpus.ts` 增加 candidate/judge/score/test 的上下文正则与中文等价词；保留 `integrity test` 等业务句为绿，用假阳性负例钉住。
6. **无强制器的规则显式登记**：`docs/policy.md` 增 P7 规则台账，只列 3 条 prose-only 常驻规则，逐条给当前观测、owner 与复审日；不冒充 gate，不在真强制前删除安全/运维红线。
7. **两处负载敏感断言去抖动**：`dock-tab-strip-in-view` 的固定 5ms sleep 改 `vi.waitFor`；`hub-pulse-sync` 对 20ms 超时的墙钟上界从 1s 放宽到 4s（默认超时仍是 5s，仍能区分误用默认值）。
8. **发布字节可复现**：`clientStylesheetMeta` 按 stylesheet path 排序后再生成 `meta.stylesheets`；同源重复构建不再因 tsdown 并行 load 顺序改变 `client.js` / tarball 字节。
9. **覆盖率档的测试预算**：`coverage-ratchet` 只在覆盖率子进程加 `--testTimeout=300000 --hookTimeout=300000`；hub-docs 的轮询窗口从 3s/5s 提到 15s/20s，host-loader BUG-509 的目录等待从 3s 提到 20s。`pnpm test` 的 60s 快速反馈不变。

## 备选方案

- **新建独立 gate**：会触碰 `MAX_GATES=58` 封顶并制造第二套装配/留证；把裁决合同放进 runner，把豁免校验并入 `debt-ceiling.spec.ts`。
- **直接禁 `test/judge/score/candidate` 裸词**：会把 `ceo-cross-func-conflict-preserve` 的 PRD「integrity test」判成考场泄漏；选择只拦 eval 语境搭配。
- **强制每次 `verify` 都重打 `_dist`**：CI/fresh clone 没有 tgz，必然误杀；保留 absent→skip、partial→fail、complete→check 三态。

## 后果

- 后续任何 gate 若一次裁决都不发，会被 runner 记为失败，不再能把 `ALL PASS` 当全绿；`gate-wiring` 的注释留证仍只是注释。**边界**：发过一条 PASS/WARN 后再早退仍不在本轮兜底范围，需靠 mutation/代码审。
- 新加 inline 豁免必须改登记表并同步 ceiling；到期字段进入已有 `validateExemptionRecord` 校验。
- 发布物 partial 不再静默；旧 `_dist` 必须重打并生成 manifest。
- Eval 词表会拦常见考场搭配，但不误伤 `integrity test` 等正常业务文本。
- 未解决的边界：真模型异厂商盲评仍需第二厂商 provider；本轮只补同厂商校准与顺序互换，不把它冒充跨厂商证据。
- 未闭合的发布缺口：`pnpm release --verify` 已跑到覆盖率档，但 `coverage:ratchet` 仍报 19 个既有文件回归（R8 之后基线未同步）；本轮只修新增 helper 的覆盖与超时/等待，不把基线下调冒充通过。

## 验证

- `tests/checks/verify-cli.test.ts`：`runGateSelection` 的空壳 gate 进入 `failed/noVerdict`，且 runner 源码必须保留 `verdictCount`/`selection.noVerdict` 守卫。
- `tests/checks/gates-negative.test.ts`：`_dist` 有 tarball 无 manifest → FAIL；只有 tracked 手册 → SKIP。
- `tests/repo/budget/debt-ceiling.spec.ts`：inline registry 的组、ceiling、reason/expiresAt/approver 与总数。
- `tests/tools/behavior-eval-corpus.spec.ts`：四种考场搭配被拦、`integrity test` 不误报。
- `tests/client/ui/style-lifecycle.spec.ts`：反序插入的 styles Map 仍输出按 path 排序的 meta；若恢复 Map 插入序，断言转红。
- `dist-freshness` 对 partial 恢复 skip、或空壳 gate 不再被记为 failed 时，`tests/checks/gates-negative.test.ts` / `tests/checks/verify-cli.test.ts` 立即转红。
