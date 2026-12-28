# Audit Log Streamer & Ingestion Interface Architecture

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Scope: Pure software deployment on managed Linux container runtime (no bespoke hardware)
- Status: Static architecture specification (no runtime checks executed; all verification points marked `[pending-runtime-verification]`)

## 1. Five Engineering Domains (SA-P01 / SA-P02)
| Domain | In / Out | Falsifiable Basis |
|---|---|---|
| Software | In | Ingestion webhook endpoint, backpressure/dead-letter telemetry counters, PostgreSQL retry queue, and append-only audit hash chain (`PRD-REQ-01`, `PRD-REQ-02`, `StRS-01`, `IF-INGEST-01`). |
| Firmware | Out | `PRD-2026-Q4` Scope Boundary specifies managed Linux containers only; zero firmware deliverables. |
| Electrical | Out | `PRD-2026-Q4` Scope Boundary excludes electrical design or custom power hardware. |
| Mechanical | Out | `PRD-2026-Q4` Scope Boundary excludes physical enclosures or mechanical assemblies. |
| System Test | In | Interface contract checks for `IF-INGEST-01` (200 req/s, SLA <= 30s, backpressure drop-counter alerting, 503+dead-letter drain <= 30s), crash recovery (<= 15s), and failover (< 15s) `[pending-runtime-verification]`. |

## 2. Three-Level Architecture & Traceability (SA-P03 / SA-P04 / SA-P05)

### 2.1 System Level
- **Reconciliation Audit & Ingestion Platform** (`SYRS-01` -> `PRD-REQ-01`, `SYRS-02` -> `PRD-REQ-02`, `StRS-01`): Multi-AZ Linux container pipeline exposing `IF-INGEST-01` with structured backpressure drop-counter telemetry (no silent drops).

### 2.2 Subsystem Level
- **Ingestion & Matching Engine** (`SYRS-01` -> `PRD-REQ-01`): Accepts 200 req/s HTTPS JSON payloads on `IF-INGEST-01`, validates event idempotency in PostgreSQL, emits monotonic ingress/reject/backpressure counters, and meets SLA <= 30s (steady-state p99 HTTP ack <= 120ms, 0 duplicate inserts). Owner: Telemetry & Ingress Team.
- **Deduplication & Retry Worker** (`SYRS-02` -> `PRD-REQ-02`): Drains durable PostgreSQL advisory retry queue, rejects malformed payloads with HTTP 400 (incrementing malformed counter), persists downstream 503 failures to the dead-letter table (incrementing dead-letter depth counter), and guarantees 0 orphan ledger entries on crash via WAL atomicity. Owner: Ledger Reliability Team.
- **Ledger Audit & Failover Subsystem** (`StRS-01`): Maintains dual-signoff append-only SHA-256 hash chain and promotes the synchronous multi-AZ standby in < 15s. Owner: Platform Infrastructure Team.

### 2.3 Interface Level
- **`IF-INGEST-01`** (`IRS-01` -> `SYRS-01`):
  - `direction`: inbound
  - `medium`: HTTPS JSON
  - `protocol`: TLS1.3/REST
  - `frequency`: 200rps
  - `failure`: 503+dead-letter-retry (emits backpressure and dead-letter counter alerts; 0 silent drops)

## 3. Trade-Off Table (SA-P06)
| Decision | Chosen | Given Up | Cost | Reversal Condition | Cites |
|---|---|---|---|---|---|
| Backpressure signaling | Explicit HTTP 503 + dead-letter counter alerting inside `IF-INGEST-01` | Unbounded in-memory buffering | Callers observe transient 503s during extreme spikes | Partner contract prohibits 503 backpressure responses | `IF-INGEST-01`, `PRD-REQ-02`, `SYRS-01` |
| Retry queue backend | PostgreSQL advisory queue with transactional outbox | Separate Kafka cluster | Lower burst throughput ceiling than multi-broker Kafka | Sustained load exceeds 1,500 req/s | `PRD-REQ-01`, `PRD-REQ-02`, `SYRS-02` |
| Governance & failover | Dual-signoff SHA-256 chain + synchronous multi-AZ standby | Single-AZ async replica | ~2–4ms cross-AZ write latency | `StRS-01` SLA or governance requirement amended | `StRS-01`, `PRD-REQ-02` |

## 4. Verification Points (Static Spec — Pending Runtime Execution)

### 4.1 Functional, Throughput & Governance Verification Points
| ID | Cites | What Must Be Proven | Status |
|---|---|---|---|
| VP-01 | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` | 200 req/s inbound HTTPS JSON with duplicate keys -> SLA <= 30s, p99 ack <= 120ms, 0 duplicate ledger inserts, ingress counter equals accepted count. | `[pending-runtime-verification]` |
| VP-02 | `PRD-REQ-02`, `SYRS-02` | Malformed UTF-8/JSON inputs rejected with HTTP 400, 0 ledger mutations, malformed counter increments by exact input count. | `[pending-runtime-verification]` |
| VP-03 | `StRS-01` | Dual-signoff mutations append verifiable SHA-256 hash chain entries; altering history invalidates chain check. | `[pending-runtime-verification]` |

### 4.2 Recorded-Time & Fault-Path Verification Points (Listed Separately per SA-P07)
| ID | Cites | Fault / Recorded-Time Condition to Prove | Status |
|---|---|---|---|
| VP-F01 | `PRD-REQ-02`, `SYRS-02` | Worker `kill -9` mid-batch -> 0 orphan ledger entries, recovery <= 15s (recorded monotonic clock). | `[pending-runtime-verification]` |
| VP-F02 | `IF-INGEST-01`, `PRD-REQ-02`, `SYRS-02` | Inject 10s downstream HTTP 503 outage at 200 req/s -> backpressure/dead-letter counters match exact queued count (0 silent drops) and drain in <= 30s post-recovery (recorded clock). | `[pending-runtime-verification]` |
| VP-F03 | `StRS-01`, `PRD-REQ-01` | Terminate primary AZ under 200 req/s load -> synchronous standby failover < 15s (recorded clock) with 0 committed entries lost. | `[pending-runtime-verification]` |

## 5. Notes
- `[fact]` Zero unlisted interfaces exist; backpressure drop-counter alerting is scoped directly onto `IF-INGEST-01`.
- `[to-verify]` Runtime metrics and alert firing evidence pending staging execution.
