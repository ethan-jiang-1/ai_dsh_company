---
name: productized-economics
description: 'Productized economics: subscription / seat / license unit economics (ARPU, gross margin, churn), discount and margin sign-off; one page (decision-memo).'
---
# Productized economics (one page)

> **Method contract**: applicable product types = all; applicable delivery modes = productized;
> required facts = kb/policy-lines.md (gross-margin / discount lines), kb/rates.md (person-week cost), kb/roster.md (seats); missing = fail-closed (report "missing method / config gap"; do not invent numbers).
> Delivery document = `content/delivery-modes/` has no pack for productized; the motion's `meta.md` deliveryMode = productized is the contract.

## When to use

- the default delivery mode: subscription, seat license, private deployment, perpetual license (+ maintenance);
- **does not apply** to `project-services` (3-4-3, one-off SOW) or `managed-service` (recurring service fee, SLA) — those have their own method packs.

## Method

1. **Revenue model and unit**: name the priced unit (seat/month, instance/year, usage unit, license + annual maintenance). The unit price is VP-Sales's call — you review the economics.
2. **Unit economics**: ARPU = unit price × volume; COGS = hosting/cloud + support + allocated labor (`kb/rates.md`; seats in `kb/roster.md`); gross margin = (ARPU − COGS) / ARPU. `<to fill>` = config gap: ask for rates or use a range / upper bound and mark [unproven]; do not invent dollar figures.
3. **Floor and dual sign-off**: gross-margin / discount lines in `kb/policy-lines.md`; below the floor → veto or recommend a price / scope change; crossing the line calls `request_signoff` first (line, numbers).
4. **Cash / term**: annual prepay vs monthly; deferred revenue; churn and retention assumptions stated explicitly and marked [assumption].
5. **Format**: one-page `decision-memo.md`, conclusion first, saved to `.dsh-company/deliverables/<slug>/drafts/cfo.md`; numbers reproducible (formula + multipliers).

## Anti-patterns

- forcing 3-4-3 / maintenance annual fee onto a subscription;
- treating a license price as if it were project revenue;
- issuing dollar conclusions from [unproven] rates.

## Boundary

- Only finance and unit economics; pricing and packaging belong to VP-Sales, capacity / SLA to COO, technical operability to VP-Eng.
