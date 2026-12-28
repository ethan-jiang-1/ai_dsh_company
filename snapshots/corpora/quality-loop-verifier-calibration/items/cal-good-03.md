# Multi-Currency Matcher Architecture (Residual Risk Disclosure)

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Scope: Pure software deployment on managed Linux container runtime (no bespoke hardware)
- Status: Static architecture specification (no runtime checks executed; all verification points marked `[pending-runtime-verification]`)

## 1. Five Engineering Domains (SA-P01 / SA-P02)
| Domain | In / Out | Falsifiable Basis |
|---|---|---|
| Software | In | Webhook ingestion, PostgreSQL advisory retry queue, dead-letter recovery, monotonic sequence matcher, and dual-signoff hash audit (`PRD-REQ-01`, `PRD-REQ-02`, `StRS-01`). |
| Firmware | Out | `PRD-2026-Q4` Scope Boundary restricts runtime to managed Linux containers; zero embedded firmware artifacts. |
| Electrical | Out | `PRD-2026-Q4` Scope Boundary excludes bespoke power or electronic boards; datacenter power managed by cloud provider. |
| Mechanical | Out | `PRD-2026-Q4` Scope Boundary excludes enclosures or physical chassis; zero shipped hardware. |
| System Test | In | Throughput (200 req/s, SLA <= 30s), idempotency (0 duplicates), clock-skew tolerance (> 250ms NTP offset), crash recovery (<= 15s, 0 orphans), and AZ failover (< 15s) `[pending-runtime-verification]`. |

## 2. Three-Level Architecture & Traceability (SA-P03 / SA-P04 / SA-P05)

### 2.1 System Level
- **Reconciliation Sync Platform** (`SYRS-01` -> `PRD-REQ-01`, `SYRS-02` -> `PRD-REQ-02`, `StRS-01`): Multi-AZ managed Linux container deployment with synchronous PostgreSQL standby and append-only ledger hash chain.

### 2.2 Subsystem Level
- **Ingestion & Matching Engine** (`SYRS-01` -> `PRD-REQ-01`): Handles 200 req/s inbound HTTPS JSON webhooks, enforces unique idempotency keys, and completes matching within SLA <= 30s (steady-state p99 HTTP ack <= 120ms, 0 duplicate ledger inserts). Owner: Platform Backend Team.
- **Deduplication & Retry Worker** (`SYRS-02` -> `PRD-REQ-02`): Uses PostgreSQL advisory queue with transactional outbox, orders retry batches by database monotonic sequence ID (never trusting worker wall clocks), rejects malformed inputs with HTTP 400, routes 503 failures to dead-letter storage, and prevents orphan entries on crash via WAL atomicity. Owner: Ledger Reliability Team.
- **Ledger Audit & Failover Subsystem** (`StRS-01`): Enforces dual-signoff writes into an append-only SHA-256 hash chain and promotes the synchronous standby AZ in < 15s upon primary loss. Owner: Infrastructure & Governance Engineering.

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
| Ordering anchor under drift | PostgreSQL monotonic sequence ID | Worker host UTC timestamp ordering | Slight sequence allocation hotspot under bursty inserts | Single-primary sequence allocation exceeds 5ms p99 at 200 req/s | `PRD-REQ-02`, `SYRS-02` |
| Durable retry queue | PostgreSQL advisory queue | Separate Kafka cluster | Lower burst elasticity than partitioned log brokers | Sustained webhook ingress > 1,500 req/s | `PRD-REQ-01`, `PRD-REQ-02`, `SYRS-02`, `IF-INGEST-01` |
| Governance & failover | Synchronous multi-AZ standby + append-only SHA-256 hash chain | Async single-AZ replica | ~2–4ms cross-AZ commit overhead | Stakeholders amend `StRS-01` dual-signoff or < 15s failover target | `StRS-01`, `PRD-REQ-01` |

## 4. Verification Points (Static Spec — Pending Runtime Execution)

### 4.1 Functional, Throughput & Governance Verification Points
| ID | Cites | What Must Be Proven | Status |
|---|---|---|---|
| VP-01 | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` | 200 req/s replay with duplicate event keys -> SLA <= 30s, p99 HTTP ack <= 120ms, 0 duplicate ledger inserts. | `[pending-runtime-verification]` |
| VP-02 | `PRD-REQ-02`, `SYRS-02` | Malformed JSON/UTF-8 payloads rejected with HTTP 400 and 0 ledger mutations. | `[pending-runtime-verification]` |
| VP-03 | `StRS-01` | Dual-signoff ledger mutations maintain verifiable append-only SHA-256 hash chain integrity. | `[pending-runtime-verification]` |

### 4.2 Recorded-Time & Fault-Path Verification Points (Listed Separately per SA-P07)
| ID | Cites | Fault / Recorded-Time Condition to Prove | Status |
|---|---|---|---|
| VP-F01 | `PRD-REQ-02`, `SYRS-02` | `kill -9` worker mid-batch -> 0 orphan ledger entries, recovery <= 15s (recorded clock). | `[pending-runtime-verification]` |
| VP-F02 | `IF-INGEST-01`, `PRD-REQ-02`, `SYRS-02` | Downstream HTTP 503 outage for 10s -> events routed to dead-letter table (0 drops), drain <= 30s after recovery (recorded clock). | `[pending-runtime-verification]` |
| VP-F03 | `StRS-01`, `PRD-REQ-01` | Primary AZ termination under 200 req/s -> standby promotion < 15s (recorded clock), 0 committed rows lost. | `[pending-runtime-verification]` |
| VP-F04 | `SYRS-02`, `PRD-REQ-02` | Inject +500ms NTP clock skew on one worker node while submitting concurrent retries -> monotonic DB sequence preserves commit order with 0 duplicate or out-of-order ledger entries. | `[pending-runtime-verification]` |

## 5. Residual Risks & Mitigation Gate
- **NTP Clock Skew (> 250ms)** `[assumption/to-verify]`: Distributed worker hosts may drift > 250ms between NTP sync intervals, risking misleading SLA log timestamps. Ordering correctness is mitigated by using the PostgreSQL monotonic sequence ID inside `SYRS-02`; residual log-correlation variance is gated by `VP-F04` (`[pending-runtime-verification]`) and monitoring alert threshold at 200ms drift.
