---
name: productized-pricing
description: 'Productized pricing: tiers / seats / usage add-ons / annual prepay, discount and margin sign-off, CAC and retention; one page (decision-memo).'
---
# Productized pricing (one page)

> **Method contract**: applicable product types = all; applicable delivery modes = productized;
> required facts = kb/policy-lines.md (discount / gross margin), kb/rates.md (person-week cost); missing = fail-closed (report "missing method / config gap"; do not force 3-4-3).
> Delivery document = `content/delivery-modes/` has no pack for productized; `meta.md` deliveryMode = productized is the contract.

## When to use

- the default delivery mode: subscription, seat license, private deployment, perpetual license (+ maintenance);
- **does not apply** to `project-services` (project 3-4-3) or `managed-service` (monthly service fee) — use their own pricing skills.

## Method

1. **Packaging**: tiers, priced unit (seat/month, instance/year, usage add-on), what is included in each tier.
2. **Price**: take the cost baseline from CFO (do not recompute unit economics here); price so that gross margin clears the line in `kb/policy-lines.md`.
3. **Discounts**: the discount / gross-margin line in `kb/policy-lines.md`; if crossed → CFO + CEO dual sign-off; ask CFO for the margin calculation.
4. **Term and cash**: annual prepay, multi-year commitment, ramp, renewal uplift; note the cash-flow effect (CFO owns the decision).
5. **Demand evidence**: win/loss, pipeline, CAC / retention assumptions stated with sources or [assumption]; never invent customers.
6. **Output**: one-page `decision-memo.md`, saved to `drafts/vp-sales.md`; conclusion first; label numbers [fact/assumption].

## Boundary

- Only pricing and commercial terms; cost / unit economics belongs to CFO, capacity / SLA to COO, technical boundary to VP-Eng.
