---
name: productized-ops
description: 'Productized delivery operations: activation / onboarding, support tier, capacity, service metrics, incident and upgrade cadence; one page (ops-review-note).'
---
# Productized delivery operations (one page)

> **Method contract**: applicable product types = all; applicable delivery modes = productized;
> required facts = kb/roster.md (seats), kb/policy-lines.md; missing = fail-closed (report "missing method / config gap"; do not judge "no one" and do not invent names).
> Delivery document = `content/delivery-modes/` has no pack for productized; `meta.md` deliveryMode = productized is the contract.

## When to use

- the default delivery mode: subscription / seat license / private deployment / perpetual license;
- **does not apply** to `project-services` (one-off SOW/UAT) or `managed-service` (ongoing SLA) — those have their own method packs.

## Method

1. **Activation / onboarding**: time-to-value, who does what (self-serve vs assisted), the first-run steps and the completion signal.
2. **Support tier and service scope**: what is included (response time, channels, hours), what is not. Unmeasurable = not a promise.
3. **Capacity**: seats from `kb/roster.md`, workload per account, headroom for peak; `<to fill>` = config gap.
4. **Service metrics and incidents**: uptime, response time, ticket volume; P1/P2 levels, communication, postmortem owner; upgrade / rollback cadence.
5. **Acceptance (productized)**: a product metric (activation rate, uptime, time-to-value) — not a UAT / sign-off sheet.
6. **Output**: one-page `ops-review-note.md`, saved to `drafts/coo.md`; conclusion first; state the reason when exercising veto.

## Boundary

- Only delivery operations; unit economics to CFO, pricing to VP-Sales, technical operability to VP-Eng.
