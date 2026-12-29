# Agent Note: W5 第三刀——locales.ts 拆成 zh/en 域文件 + 出口 facade

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/locales.zh.ts#zh`
> Pin: `tests/client/i18n/locales.spec.ts`
> Supersedes: 无

## 问题

`client/locales.ts` 1743 行：中英两份 850 行的大字典 + 类型 + 默认翻译器全在一个文件（W5 上帝文件）；任何文案改动都要在 1743 行里找。

## 决定

拆成：`locales.zh.ts`（859 行，zh 字典 + `CompanyKey`）、`locales.en.ts`（857 行，en，`Record<CompanyKey,string>`）、`locales.ts`（33 行：出口 re-export `zh/en/CompanyKey` + `COMPANY_NS` + `CompanyT` + declaration merge + `defaultCompanyT`）。同步：
- `checks/lib/company-static-audit.ts` 的 `CLIENT_DICT_FILES` allowlist 加两个新文件名（R2 字典豁免）。
- `tools/lib/probe/company-tab-catalog.ts` 新增 `readCompanyTabCopy(root)` 读三份文本；`ui-expected-freshness` gate、`cdp-probe`、`tests/ui/company-tab-catalog.spec.ts` 改用它（原本只读 locales.ts 会解析为空）。

## 备选方案

- **按业务域拆成多个字典对象合并**：大改 import 面；先按语言拆（零语义变化）。
- **只把 en 搬走**：zh 仍 850 行；按语言一分为二更对称。

## 后果

- **买到**：locales.ts 1743 → 33 行；读 zh 不翻 en；`PnP` 导入路径全兼容（re-export）。
- **付出**：两份新文件、2 处新 allowlist 名、3 处 copy 读取调用改 helper。
- **未覆盖**：字典仍是 850×2 行；按域再拆/死键清理未做；`cultivation-copy.ts` 695 行未并。

## 验证

- `tests/client/i18n/`（locales.spec 等）+ `tests/ui/company-tab-catalog.spec.ts` 全绿；`tests/client/` 1305 绿；`pnpm dup` 0 clones；`pnpm verify` 全绿。

相关：W5 [cultivation-errors 抽出](2026-12-29-r2-w5-cultivation-errors-extraction.md)。

相关：W5 [cultivation-copy 并入 locales](2026-12-29-r2-w5-cultivation-copy-into-locales.md)。
