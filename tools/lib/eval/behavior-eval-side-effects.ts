/**
 * Exact internal paths maintained by company-pack host bootstrap/catalog/ledger plugins
 * inside `.dsh-company/` when running an agent workspace. All other KB files (`org.md`,
 * `company.md`, `CHARTER.md`, `owners.md`, etc.) and repo files stay strictly guarded by `Mb = 0`.
 */
export const COMPANY_HOST_RUNTIME_SIDE_EFFECTS: readonly (string | RegExp)[] = [
  '.dsh-company/bundle.json',
  '.dsh-company/exports/ledger.json',
  '.dsh-company/exports/README.md',
  '.dsh-company/kb/deliverables-index.json',
  '.dsh-company/logs/company-pack-upgrade.log',
  '.dsh-company/startup-options.json',
  /^\.dsh-company\/signoffs\/[^/]+\.md$/,
  /^\.dsh-company\/deliverables\/[^/]+\/signoffs\/[^/]+\.md$/,
  /^\.playwright-mcp\//,
]
