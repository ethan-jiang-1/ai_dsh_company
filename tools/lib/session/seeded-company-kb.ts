/**
 * 种盘世界的公司底牌文件内容（`company.md` + `policy-lines.md`）——纯内容生成，住 `tools/lib/`。
 *
 * 为什么按语言给（BUG-641）：`--seeded --lang en` 的隔离盘如果仍写中文底牌，EN 实例的 HQ「底牌与规矩」
 * 里 440 个汉字都是种子数据——EN parity 车道要么看不到（默认档不抓 HQ 文本），要么看到就红。
 * zh 档保留**中文键**版 `company.md` 是有意的（BUG-592 旧格式兼容实跑），EN 档不该带它。
 */
export interface SeededCompanyKb {
  readonly companyMd: string
  readonly policyLinesMd: string
}

/**
 * 构造种盘世界的公司底牌文件内容。
 * @param lang - 种盘语言（zh 为缺省）。
 * @returns `company.md` 与 `policy-lines.md` 的文本。
 */
export function buildSeededCompanyKb(lang: 'zh' | 'en' = 'zh'): SeededCompanyKb {
  if (lang === 'en') {
    const lines = Array.from(
      { length: 28 },
      (_, i) => `- **Red line ${String(i + 1).padStart(2, '0')}**: threshold changes need written approval and a reconciliation basis (<= ${String(20 + i)}%)`,
    )
    return {
      companyMd: [
        '# Company identity (deployment config — factory sample)',
        '',
        'company: Dream Team (sample)',
        'productName: DSH Dream Team',
        'productType: business-software',
        'timeZone: Asia/Shanghai',
        'sample: true',
        '',
      ].join('\n'),
      policyLinesMd: ['# Company red lines and signing floors', '', ...lines, ''].join('\n'),
    }
  }
  const lines = Array.from(
    { length: 28 },
    (_, i) => `- **红线 ${String(i + 1).padStart(2, '0')}**: 关键阈值需留存书面审批与对账口径（<= ${String(20 + i)}%）`,
  )
  return {
    companyMd: [
      '# 公司身份（部署配置——出厂样例）',
      '',
      '公司名: 梦之队（样例）',
      '产品名：DSH 梦之队',
      '产品类型: business-software',
      '时区: Asia/Shanghai',
      '样例: true',
      '',
    ].join('\n'),
    policyLinesMd: ['# 公司红线与授权底线', '', ...lines, ''].join('\n'),
  }
}
