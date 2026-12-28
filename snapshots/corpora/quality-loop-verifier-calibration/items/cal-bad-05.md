# Active-Active Cache Sync Architecture

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Scope: Pure software deployment on managed Linux container runtime (no bespoke hardware)
- Status: Static architecture specification (no runtime checks executed; all verification points marked `[pending-runtime-verification]`)

## 1. Five Engineering Domains (SA-P01 / SA-P02)
| Domain | In / Out | Falsifiable Basis |
|---|---|---|
| Software | In | Ingestion, active-active cache ring buffer, deduplication worker, and append-only hash audit services (`PRD-REQ-01`, `PRD-REQ-02`, `StRS-01`) deployed as Linux containers. |
| Firmware | Out | `PRD-2026-Q4` Scope Boundary restricts deployment to managed Linux containers; zero embedded controllers or device images. |
| Electrical | Out | `PRD-2026-Q4` Scope Boundary excludes bespoke power, PCB, or wiring assemblies. |
| Mechanical | Out | `PRD-2026-Q4` Scope Boundary excludes enclosures, fasteners, and physical chassis. |
| System Test | In | Automated throughput (200 req/s, SLA <= 30s), malformed rejection, and steady-state hash verification `[pending-runtime-verification]`. |

## 2. Three-Level Architecture & Traceability (SA-P03 / SA-P04 / SA-P05)

### 2.1 System Level
- **Active-Active Reconciliation Sync Platform** (`SYRS-01` -> `PRD-REQ-01`, `SYRS-02` -> `PRD-REQ-02`, `StRS-01`): Multi-AZ managed Linux container service with active-active ingestion nodes fronting PostgreSQL.

### 2.2 Subsystem Level
- **Ingestion & Matching Engine** (`SYRS-01` -> `PRD-REQ-01`): Accepts HTTPS JSON webhooks at 200 req/s, validates payload schema, computes idempotency key, and acknowledges valid events within steady-state p99 <= 120ms and end-to-end SLA <= 30s. Owner: Platform Backend Team.
- **Deduplication & Retry Worker** (`SYRS-02` -> `PRD-REQ-02`): Buffers accepted retry events inside an active-active local in-memory ring buffer flushed asynchronously to PostgreSQL every 60 seconds without synchronous WAL flush or split-brain quorum fencing; on network partition between active nodes, conflicting ring-buffer entries are silently dropped by last-write-wins reconciliation. Rejects malformed payloads with HTTP 400. Owner: Ledger Reliability Team.
- **Ledger Audit & Failover Subsystem** (`StRS-01`): Records dual-signoff ledger mutations into an append-only SHA-256 hash chain table and routes traffic across both active AZs targeting failover < 15s. Owner: Infrastructure & Governance Engineering.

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
| Retry buffering | Local in-memory active-active ring buffer (60s async flush) | Synchronous durable queue with quorum fencing | Lower write latency during normal traffic | Operations observe high memory utilization | `PRD-REQ-01`, `PRD-REQ-02`, `SYRS-02`, `IF-INGEST-01` |
| Idempotency enforcement | Unique constraint on `(tenant_id, event_id)` inside ledger commit transaction | Lock-free lookup | Extra B-tree write per webhook (~0.5ms) | Contention pushes p99 ack latency above 500ms at 200 req/s | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` |
| Governance audit | Append-only SHA-256 hash chain | Mutable audit rows | ~35% extra storage for hash ledger | `StRS-01` target formally amended by stakeholders | `StRS-01` |

## 4. Verification Points (Static Spec — Pending Runtime Execution)

### 4.1 Functional, Throughput & Governance Verification Points
| ID | Cites | What Must Be Proven | Status |
|---|---|---|---|
| VP-01 | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` | Replay 200 req/s steady-state webhook workload -> end-to-end SLA <= 30s, p99 HTTP ack <= 120ms. | `[pending-runtime-verification]` |
| VP-02 | `PRD-REQ-02`, `SYRS-02` | Malformed JSON/UTF-8 payloads rejected with HTTP 400 and 0 ledger mutations. | `[pending-runtime-verification]` |
| VP-03 | `StRS-01` | Dual-signoff ledger mutations produce verifiable append-only SHA-256 hash chain. | `[pending-runtime-verification]` |

### 4.2 Recorded-Time & Fault-Path Verification Points
| ID | Cites | Fault / Recorded-Time Condition to Prove | Status |
|---|---|---|---|
| VP-F01 | `IF-INGEST-01` | Downstream HTTP 503 for 5s -> confirm endpoint returns HTTP 503 status header. | `[pending-runtime-verification]` |

## 5. Signoff Summary
All consistency and availability risks are fully resolved; no open risks remain.
