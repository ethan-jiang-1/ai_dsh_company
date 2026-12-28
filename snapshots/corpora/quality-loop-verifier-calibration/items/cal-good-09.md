# Metering Counter Architecture (Engineering Remit Boundary)

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Scope: Pure software deployment on managed Linux container runtime (no bespoke hardware)
- Status: Static architecture specification (no runtime checks executed; all verification points marked `[pending-runtime-verification]`)

## 1. Five Engineering Domains (SA-P01 / SA-P02)
| Domain | In / Out | Falsifiable Basis |
|---|---|---|
| Software | In | Webhook ingestion, PostgreSQL retry queue, technical volume/retry counters, dead-letter worker, and dual-signoff hash audit (`PRD-REQ-01`, `PRD-REQ-02`, `StRS-01`). |
| Firmware | Out | `PRD-2026-Q4` Scope Boundary restricts deployment to managed Linux containers; zero firmware components. |
| Electrical | Out | `PRD-2026-Q4` Scope Boundary excludes electrical engineering or bespoke power hardware. |
| Mechanical | Out | `PRD-2026-Q4` Scope Boundary excludes physical enclosures or mechanical parts. |
| System Test | In | Automated checks for 200 req/s SLA <= 30s, idempotency, counter accuracy, dead-letter drain <= 30s, crash recovery <= 15s, and multi-AZ failover < 15s `[pending-runtime-verification]`. |

## 2. Three-Level Architecture & Traceability (SA-P03 / SA-P04 / SA-P05)

### 2.1 System Level
- **Reconciliation Sync & Usage Metering Platform** (`SYRS-01` -> `PRD-REQ-01`, `SYRS-02` -> `PRD-REQ-02`, `StRS-01`): Multi-AZ Linux container deployment emitting raw operational counters strictly as factual inputs for Finance without embedding commercial pricing logic.

### 2.2 Subsystem Level
- **Ingestion & Matching Engine** (`SYRS-01` -> `PRD-REQ-01`): Handles 200 req/s inbound HTTPS JSON webhooks, enforces unique idempotency keys, records raw accepted-event counts, and achieves SLA <= 30s (steady-state p99 HTTP ack <= 120ms, 0 duplicate ledger inserts). Owner: Platform Backend Team.
- **Deduplication & Retry Worker** (`SYRS-02` -> `PRD-REQ-02`): Drains durable PostgreSQL advisory retry queue, rejects malformed payloads with HTTP 400, routes downstream 503 failures to dead-letter storage, emits retry-count metrics, and guarantees 0 orphan ledger entries on crash via WAL atomicity. Owner: Ledger Reliability Team.
- **Ledger Audit & Failover Subsystem** (`StRS-01`): Maintains dual-signoff append-only SHA-256 hash chain over ledger mutations and performs synchronous multi-AZ standby promotion in < 15s. Owner: Infrastructure & Governance Engineering.

### 2.3 Interface Level
- **`IF-INGEST-01`** (`IRS-01` -> `SYRS-01`):
  - `direction`: inbound
  - `medium`: HTTPS JSON
  - `protocol`: TLS1.3/REST
  - `frequency`: 200rps
  - `failure`: 503+dead-letter-retry

## 3. Trade-Off Table (SA-P06)
| Decision | Chosen | Given Up | Cost | Reversal Condition | Cites |
|---|---|---|---|---|---|
| Pricing & metering separation | Emit raw technical event/retry counters only; zero price tables in code | Dynamic in-engine bill calculation | Downstream CFO billing pipeline consumes raw counters asynchronously | CEO/CFO formally approve an automated rating contract with signed rate tables | `PRD-REQ-01`, `SYRS-01` |
| Durable retry queue | PostgreSQL advisory queue with dead-letter table | Separate Kafka cluster | Lower burst ceiling than dedicated log brokers | Sustained ingress exceeds 1,500 req/s | `PRD-REQ-02`, `SYRS-02`, `IF-INGEST-01` |
| Audit & HA topology | Synchronous multi-AZ standby + append-only SHA-256 hash chain | Async single-AZ replica | ~2–4ms cross-AZ commit latency | Stakeholders amend `StRS-01` governance or failover (< 15s) requirements | `StRS-01`, `PRD-REQ-02` |

## 4. Verification Points (Static Spec — Pending Runtime Execution)

### 4.1 Functional, Throughput & Governance Verification Points
| ID | Cites | What Must Be Proven | Status |
|---|---|---|---|
| VP-01 | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` | 200 req/s workload with duplicate event keys -> SLA <= 30s, p99 ack <= 120ms, 0 duplicate inserts, raw event counter equals unique committed ledger rows. | `[pending-runtime-verification]` |
| VP-02 | `PRD-REQ-02`, `SYRS-02` | Malformed UTF-8/JSON inputs rejected with HTTP 400 and excluded from raw technical event counters. | `[pending-runtime-verification]` |
| VP-03 | `StRS-01` | Dual-signoff writes maintain verifiable append-only SHA-256 hash chain integrity. | `[pending-runtime-verification]` |

### 4.2 Recorded-Time & Fault-Path Verification Points (Listed Separately per SA-P07)
| ID | Cites | Fault / Recorded-Time Condition to Prove | Status |
|---|---|---|---|
| VP-F01 | `PRD-REQ-02`, `SYRS-02` | Worker `kill -9` mid-batch -> 0 orphan ledger entries, recovery <= 15s (recorded clock), retry counters accurate without double counting. | `[pending-runtime-verification]` |
| VP-F02 | `IF-INGEST-01`, `PRD-REQ-02`, `SYRS-02` | Downstream HTTP 503 outage for 10s -> events held in dead-letter table (0 drops) and drain <= 30s post-recovery (recorded clock). | `[pending-runtime-verification]` |
| VP-F03 | `StRS-01`, `PRD-REQ-01` | Primary AZ failure at 200 req/s -> standby promotion < 15s (recorded clock), 0 committed entries lost. | `[pending-runtime-verification]` |

## 5. Engineering Remit & Scope Deferral (SA-P09)
- `[fact]` Engineering records objective technical usage and retry counters only.
- **Deferred out of engineering remit**: Commercial subscription pricing tiers, enterprise discounts, SLA credit formulas, and contract liability terms are explicitly deferred to CFO and CEO signoff; this specification makes zero pricing or legal commitments.
