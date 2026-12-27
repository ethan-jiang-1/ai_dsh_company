# dsh-company-pack

Six-role virtual company for DSH — CEO / VP-Eng / VP-Sales / COO / CFO / CMO presets, worker and
quality-loop support presets, company handbook, and the company Web tabs.

This README ships inside the npm tarball. Repository-only documentation, tests, probes and release
tooling are intentionally not part of the package.

## Install

In DSH, open **Plugins → Add plugin** and enter `dsh-company-pack` (registry) or the absolute path of
the tarball (manual distribution). When the install finishes, press **Enable now** on the completion
screen (or switch the bundle on under **Installed plugins**). Closing that screen leaves the bundle
installed but off; an installed-only bundle does not run.

For a CLI web profile, initialize the `company` profile from the web template and add the package
(run the first command only when the profile does not exist; it replaces an existing profile):

```sh
dsh --profile company --from-default-profile web --dump-default-config
dsh plugin --profile company add <tarball-or-registry-spec>
```

The DSH plugin installer uses pnpm. DSH Desktop bundles pnpm; for the npm-installed CLI, pnpm must be
on `PATH`. When it is missing, DSH prints the remediation instead of a silent failure:

```text
dsh: pnpm was not found; install pnpm and make it available on PATH.
```

Restart the profile you installed into, then start with the same entry point.

## Runtime contract

- DSH window: `engines.dsh` (`>=0.3.0-rc.4 <0.4.0-0`). A version outside the window is rejected by
  the installer.
- Node.js requirement: `engines.node` (`^24.22.3 || >=26.13.1`). DSH Desktop bundles a compatible Node runtime;
  for npm-installed `dsh` CLI / `dsh web`, verify `node --version` satisfies `^24.22.3 || >=26.13.1`.
- Client surface: **web** only. The client factory requires the web platform baseline modules
  `react`, `react/jsx-runtime` and `@deepseek-ai/dsh-client-ui-primitives`; the host module table
  provides the React baseline, and `dsh.client.inject` declares the package row the factory needs.
  The other `dsh.client.inject` entries are **composition/ordering edges**: their code is inlined in
  this bundle, but the host still needs those package rows to arrive before the company client
  activates. `inject` is therefore not a one-to-one mirror of the factory's `require` calls.
- Company state lives in `<workspace>/.dsh-company/`, never inside the installed package directory.
  Upgrading the package replaces package bytes; user state is only filled in where missing.

## Verify

- `dsh --profile company --dump-config` lists the `company-client` row (the session-search group was removed on 2026-12-01, see the Note).
- Starting the profile produces no `did not activate` / `skipping profile bundle` diagnostics.
- Before restarting, the Plugins page shows `Dream Team Company Pack` **enabled**; after restarting into the
  company profile, `cordis.patch.yml` disables `ui-plugin-manager` to streamline the sidebar, so verify via
  the sidebar brand, default `ceo` preset, right-sidebar company tabs, and zero broken preset diagnostics in
  startup logs.

## Diagnostics

In a company session, `/company-diagnostics` (or `/company-diagnostics status`) prints a read-only
summary of the workspace basename, data gate, writer lease, preset mount health, the web client module
graph (missing declared `dsh.client.inject` packages are named), derived cache size and recent
client/host errors (host paths are normalized before display). Browser errors are
appended to `<DSH_HOME>/logs/company-client-errors.log` (token-like values redacted, rotated at
256 KiB). The log is local and may still contain error context; treat it as sensitive and remove it
if you no longer need it. Company state under the workspace is not touched.

## Upgrade / remove

- Upgrade by installing a newer version over the old one (`dsh plugin --profile company add <tarball>` for
  CLI web profiles; for GUI profiles where `ui-plugin-manager` is hidden after install, manage via CLI or
  temporarily re-enable `ui-plugin-manager` in a profile patch), then restart the profile and hard-refresh
  the browser. There is no separate Update button for external plugins.
- Remove the plugin from the same profile (`dsh plugin --profile company remove dsh-company-pack`). Company
  state under `<workspace>/.dsh-company/` is user data and is not removed by the package; session-search was
  removed on 2026-12-01, so any leftover `<DSH_HOME>/cache/company/*.db` is safe to delete, and browser UI state uses
  `localStorage` keys `dsh-company-pack/*`, `dsh-company-hq-cultivation:*`, and
  `dsh-company-cultivation-chat-width`.
- Roll back by installing the previous tarball version.

## Links

- Installation, checksum, backup and rollback manual:
  <https://github.com/ethan-jiang-1/ai_dsh_company/blob/master/_dist/安装手册.md>
- Source repository: <https://github.com/ethan-jiang-1/ai_dsh_company>
- License: MIT (`LICENSE` is included in the package).
