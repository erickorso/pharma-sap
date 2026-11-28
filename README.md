<div align="center">

```
▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
  PHARMA-SAP  ·  ERP EDGE  ·  STRICT IDEMPOTENCY
  Ports & Adapters  ·  Outbox  ·  Append-only audit
  Local Compose  ·  one Render container  ·  same contract
▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀
```

[![Typing SVG](https://readme-typing-svg.herokuapp.com?font=Fira+Code&weight=600&size=20&duration=3000&pause=1000&color=5EEAD4&background=0F172A&center=true&vCenter=true&width=720&height=50&lines=Idempotency-Key+%C2%B7+zero+duplicate+orders;Outbox+%2B+Celery+%C2%B7+POST+does+not+wait+on+SAP;Nginx+least_conn+%C2%B7+WireMock+in+the+real+host+shape)](https://git.io/typing-svg)

<br/>

[![Live](https://img.shields.io/badge/Live-pharma--sap.onrender.com-14b8a6?style=for-the-badge&logo=render&logoColor=white)](https://pharma-sap.onrender.com)
[![GitHub](https://img.shields.io/badge/GitHub-erickorso-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/erickorso)
[![Web](https://img.shields.io/badge/Web-erickvargas.es-f59e0b?style=for-the-badge&logo=googlechrome&logoColor=white)](https://erickvargas.es)

![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=flat-square&logo=redis&logoColor=white)
![Celery](https://img.shields.io/badge/Celery-37814A?style=flat-square&logo=celery&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-009639?style=flat-square&logo=nginx&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

</div>

By [Erick Vargas](https://github.com/erickorso) · Live: [pharma-sap.onrender.com](https://pharma-sap.onrender.com)

> ERP edge lab. The mock speaks the SAP Order Management contract. The core does not import WireMock.

---

## What this is

A `POST /orders` that cannot create the same order twice, even if the client retries, Redis is down, or SAP is slow. The API answers `202`. The worker finishes the transfer.

| | |
|---|---|
| **Problem** | A create against a slow ERP. A retry becomes a duplicate order. The `202` cannot wait on the mock. |
| **Approach** | An `ErpPort`. Idempotency is ours (`Idempotency-Key`, unique index). The outbox row lands in the same commit. Celery calls SAP. A trigger rejects `UPDATE` and `DELETE` on `audit_logs`. |
| **Two deploys** | Compose (Nginx, two APIs, a separate worker) and one container on Render (uvicorn + mock on `127.0.0.1` + Celery). Same HTTP contract. |
| **Measured** | 11 tests. `sap_order_id` in 4.2 s. `BAD-*` closes in 1 s. `FAIL-*` (backoff) in 18 s. On Live: `/health`, `422`, `404`, `202`, and `409` while `PROCESSING`. |
| **Stack** | FastAPI · SQLAlchemy · Postgres · Redis · Celery · WireMock 3.9 · Nginx |

Design notes: [`CURSOR_PLAN.md`](./CURSOR_PLAN.md).

---

## Architecture

The API does not talk to SAP. It writes three rows and returns. The worker is the only process that crosses the port.

```text
Client
  │  Idempotency-Key + X-Correlation-ID
  ▼
Nginx :80  least_conn          (on Render: uvicorn itself)
  │
  ├─ SETNX  idempo:{key}       Redis. If Redis is down, Postgres decides
  ├─ pharma_orders             CREATION_PENDING
  ├─ idempotency_records       PROCESSING
  └─ order_outbox              same commit → 202
        │
        ▼
Celery
  └─ SapAdapter → WireMock /salesordermanagement/v3/orders
        503/500/timeout → 2s, 4s, 8s (max 3)
        400 → TRANSFER_FAILED, no retry
        ok  → sap_order_id, displayId, ETag, idempotency COMPLETED
```

```mermaid
flowchart LR
  Client --> Edge
  Edge --> API
  API --> Redis
  API --> PG[(Postgres)]
  API --> Outbox[order_outbox]
  Outbox --> Worker
  Worker --> Port[ErpPort]
  Port --> SAP[SapAdapter]
  SAP --> Mock[WireMock]
  Worker --> PG
  Worker --> Audit[audit_logs]
```

| Piece | Decision |
|---|---|
| **Idempotency** | Ours. `PROCESSING` → `409`. `COMPLETED` with the same body → replay `202` (`Idempotency-Status: replayed`). A different body → `409`. Max 50 characters. The key is SAP's `businessObjectId`. |
| **States** | Ours live in Postgres: `CREATION_PENDING` → `IN_TRANSFER` → `TRANSFER_SUCCESSFUL` \| `TRANSFER_FAILED`. SAP creates the order already in `IN_TRANSFER`. |
| **Fast path** | `SETNX` in Redis before Postgres. The unique row is still the guarantee. |
| **Contract** | Success `{success, data, error: null, meta}`. Errors are `application/problem+json` (RFC 9457) plus `code`. The SAP body is not forwarded. |
| **Correlation** | `X-Correlation-ID` is born in middleware. The same id is in the header, in `meta`, and in the log. |
| **Mock** | URL shaped like the real host. Missing `Authorization` → `401 Invalid JWT`. `FAIL-*` → `503`. `BAD-*` → `400`. A real tenant is a change of `SAP_BASE_URL` and the token. |

---

## Two topologies

The load lab and the public server are different drawings. The contract is the same.

| | Local (`docker compose`, `:80`) | Render free |
|---|---|---|
| Entry | Nginx `least_conn` | One uvicorn on `$PORT` |
| API | `backend` + `backend-2` | One process |
| Worker | Celery, concurrency 4, own container | Celery, concurrency 2, same container |
| SAP | WireMock published on `:8080` | WireMock on `127.0.0.1:8080` |
| Postgres | `localhost:5432` | `DATABASE_URL` (Neon) |
| Redis | `localhost:6379` | `REDIS_URL` (Upstash, `rediss://`) |
| Image | `backend/Dockerfile` per service | `Dockerfile` + `start.sh` |

`start.sh` starts uvicorn, waits until the mock answers, then starts Celery. The mock has no public port.

A push to `main` deploys on its own (`render.yaml`). The free plan sleeps the service: the first request after idle pays the cold start.

```mermaid
flowchart TB
  subgraph local [Compose]
    N[Nginx :80] --> A1[API]
    N --> A2[API 2]
    W4[Celery x4] --> M1[WireMock :8080]
    A1 --> PG1[(Postgres 16)]
    A2 --> PG1
    W4 --> PG1
  end
  subgraph cloud [Render]
    U[uvicorn] --> Neon[(Neon)]
    C[Celery x2] --> Neon
    C --> M2[WireMock 127.0.0.1]
    U --> Up[(Upstash)]
  end
```

---

## API

| Case | HTTP | code |
|---|---|---|
| Create accepted | 202 | — |
| Invalid body | 422 | `1000-VAL` |
| Key in `PROCESSING`, or same key and a different body | 409 | `1001-409` |
| Replay (`COMPLETED`, same body) | 202 | header `Idempotency-Status: replayed` |
| Missing order | 404 | `1000-404` |
| `PATCH` without `If-Match` | 428 | `1001-428` |
| `PATCH` with a different etag | 409 | `1001-409` |
| Unhandled | 500 | `1000-500` (no stack) |

`PATCH /orders/{id}` forwards to SAP only when `If-Match` equals the stored etag (`W/"1"` → `W/"2"`).

---

## Run

```bash
docker compose up --build
docker compose exec backend pytest
```

The client is `http://localhost`. Pytest runs inside the API container.

### Env

The process refuses to start without `DATABASE_URL` and `REDIS_URL`. There is no localhost fallback.

| Variable | Local | Render |
|---|---|---|
| `DATABASE_URL` | `postgresql+asyncpg://pharma:pharma123@db:5432/pharma_db` | Neon. `sslmode=require` becomes `ssl`. A `-pooler` host disables the statement cache |
| `REDIS_URL` | `redis://redis:6379/0` | `rediss://…` |
| `SAP_BASE_URL` | `http://sap-mock:8080/salesordermanagement/v3` | `http://127.0.0.1:8080/salesordermanagement/v3` |
| `SAP_MOCK_TOKEN` | `Bearer mock-enterprise-jwt-token` | same, in `render.yaml` |
| `SAP_RETRY_BASE` / `SAP_MAX_RETRIES` | `2` / `3` | same |

Template: [`.env.example`](./.env.example). On Render, `DATABASE_URL` and `REDIS_URL` are set in the dashboard (`sync: false`).
