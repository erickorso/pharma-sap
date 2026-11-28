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

[![Live](https://img.shields.io/badge/API-pharma--sap.onrender.com-14b8a6?style=for-the-badge&logo=render&logoColor=white)](https://pharma-sap.onrender.com)
[![Console](https://img.shields.io/badge/Console-pharma--sap.pages.dev-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)](https://pharma-sap.pages.dev)
[![GitHub](https://img.shields.io/badge/GitHub-erickorso-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/erickorso)
[![Web](https://img.shields.io/badge/Web-erickvargas.es-f59e0b?style=for-the-badge&logo=googlechrome&logoColor=white)](https://erickvargas.es)

![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL_16-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=flat-square&logo=redis&logoColor=white)
![Celery](https://img.shields.io/badge/Celery-37814A?style=flat-square&logo=celery&logoColor=white)
![Nginx](https://img.shields.io/badge/Nginx-009639?style=flat-square&logo=nginx&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)

</div>

By [Erick Vargas](https://github.com/erickorso) · Console: [pharma-sap.pages.dev](https://pharma-sap.pages.dev) · API: [pharma-sap.onrender.com](https://pharma-sap.onrender.com)

> ERP edge lab. The mock speaks the SAP Order Management contract. The core does not import WireMock.

---

## What this is

The console places one pharmacy order against a simulated SAP and shows the path that order takes.

**Problem.** A create against a slow ERP. The client retries, and the retry becomes a second order. The answer cannot wait until SAP finishes.

**How.** One `Idempotency-Key`, one Postgres row. `POST /orders` returns `202` and writes the order, the key and the outbox in the same commit. Celery calls the mock and closes the transfer. The same key is `409` while that work is in flight, and a replay of the `202` once it is done. Redis can be down: the unique row is still the guarantee. The page prints a duration only when the browser measured it.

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
| **Correlation** | One id. Middleware accepts `X-Correlation-ID` or `X-Request-ID`, or mints a UUID. The response echoes both headers. The same id is in `meta`, in the API log, and on the Celery line. |
| **Mock** | URL shaped like the real host. Missing `Authorization` → `401 Invalid JWT`. `FAIL-*` → `503`. `BAD-*` → `400`. A real tenant is a change of `SAP_BASE_URL` and the token. |

```mermaid
sequenceDiagram
  participant C as Client
  participant E as Edge
  participant R as Redis
  participant P as Postgres
  participant W as Celery
  participant S as WireMock
  C->>E: POST /orders + Idempotency-Key
  E->>R: SETNX idempo:{key}
  alt key already held
    R-->>C: 409 PROCESSING, or 202 replay
  else new key
    E->>P: order + idempotency PROCESSING + outbox
    P-->>C: 202
    W->>P: claim outbox
    W->>S: POST /orders
    S-->>W: 202 id
    W->>S: GET until TRANSFER_SUCCESSFUL
    W->>P: sap_order_id, ETag, COMPLETED
    W->>R: close the key
  end
```

Redis down skips the fast path. The unique row in Postgres is still the guarantee. `503`, `500` and timeouts retry at 2 s, 4 s, 8 s. A `400` (`BAD-*`) becomes `TRANSFER_FAILED` with no retry.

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

`start.sh` starts uvicorn on `$PORT` first, then binds WireMock to `127.0.0.1:8080`, waits until the mock answers, and starts Celery. The mock has no public port. That boot order is on `main` (`94645db`). A push to `main` deploys on its own (`render.yaml`).

### Free tier, on purpose

Render free and Neon free suspend after about 15 minutes without traffic. The next request waits while the container and the database wake. That wait is the price of a zero-cost deploy. This repo stays on the free plan: no keep-alive ping. Render's free allowance is 750 hours a month, and a ping every 10 minutes would spend those hours while the link sits idle. The first hit after a share can take tens of seconds. After the wake-up, the HTTP contract matches local.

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

## Load, measured locally

1,000 users, 25 s, one `Idempotency-Key`, through Nginx to two FastAPI processes. The `409` is answered from Redis. Postgres kept a single row.

| | One uvicorn | Nginx + 2 APIs |
|---|---|---|
| Requests | 6,944 | 33,364 |
| RPS | 283 | 1,343 |
| Median | 2.5 s | 190 ms |
| P95 | 7 s | 400 ms |
| P99 | 10 s | 5.8 s |
| Outcome | 1×202, 6,943×409 | 1×202, 33,270×409 |
| Postgres rows | 1 | 1 |
| Failures | 0 | 93×`502` (0.28%, Nginx lost the upstream) |

The cloud column is a different machine. Render free is one process, Neon and Upstash are remote, and the 1,000-user burst was not repeated there. On Live the contract matched local for `/health`, `422`, `404`, `POST` `202` and `409` while `PROCESSING`.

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
| Too many `POST /orders` or `POST /auth/token` | 429 | `1001-429`, header `Retry-After` |

`POST /orders` allows 10 per minute for the JWT subject (or the client IP when the token is missing). `POST /auth/token` allows 5 per minute per IP. Both counters are an atomic `INCR` plus `EXPIRE` on Redis. If Redis does not answer, the request is allowed and a warning is logged.

## Security

| Layer | Control |
|---|---|
| **Pages** | `_headers` sets `Content-Security-Policy` (`connect-src` is this origin and `https://pharma-sap.onrender.com`), `X-Frame-Options: DENY`, `nosniff`, and `frame-ancestors 'none'`. |
| **API** | Every response sends `nosniff`, `DENY`, `Referrer-Policy`, and `Permissions-Policy`. `Strict-Transport-Security` is set only when the host is not local. |
| **Input** | `product_sku` is `^[A-Z0-9-]{3,32}$`. `market_id` is `^[A-Z0-9]{2,10}$`. `Idempotency-Key` is `^[A-Za-z0-9_-]{1,50}$`. The console renders text in JSX. There is no `dangerouslySetInnerHTML`. |
| **Auth** | `/orders` requires a bearer JWT. `PATCH` needs the stored `If-Match`. |
| **Audit** | A Postgres trigger rejects `UPDATE` and `DELETE` on `audit_logs`. |

`PATCH /orders/{id}` forwards to SAP only when `If-Match` equals the stored etag (`W/"1"` → `W/"2"`).

### Try the cycle

`POST` of `BAD-*` and `FAIL-*` still returns `202`. The failure shows up on the order after the worker runs (`BAD-*` about 1 s, `FAIL-*` about 18 s, three retries). `PATCH` needs the etag the worker stored, so poll `GET` first. Same commands against `https://pharma-sap.onrender.com`; the first call after idle waits on the free-tier wake-up.

```bash
BASE=http://localhost
KEY="ord-$(date +%s)"
BODY='{"customer_cuid":"b9a23ee0-238d-43e9-aa64-666ad1111111","product_sku":"PARA-500","quantity":"2.00","market_id":"ES01"}'

curl -sS -D - -o /tmp/order.json -X POST "$BASE/orders" \
  -H "Content-Type: application/json" -H "Idempotency-Key: $KEY" -d "$BODY"

curl -sS -D - -o /dev/null -X POST "$BASE/orders" \
  -H "Content-Type: application/json" -H "Idempotency-Key: $KEY" -d "$BODY"

ORDER=$(jq -r .data.order_id /tmp/order.json)
ETAG=null
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  ETAG=$(curl -sS "$BASE/orders/$ORDER" | jq -r .data.etag)
  [ "$ETAG" != "null" ] && break
  sleep 1
done

curl -sS -D - -o /dev/null -X PATCH "$BASE/orders/$ORDER" \
  -H "Content-Type: application/json" -d '{"quantity":"3.00"}'

curl -sS -D - -o /dev/null -X PATCH "$BASE/orders/$ORDER" \
  -H "Content-Type: application/json" -H "If-Match: W/\"9\"" -d '{"quantity":"3.00"}'

curl -sS -D - -X PATCH "$BASE/orders/$ORDER" \
  -H "Content-Type: application/json" -H "If-Match: $ETAG" -d '{"quantity":"3.00"}'

curl -sS -D - -o /dev/null -X POST "$BASE/orders" \
  -H "Content-Type: application/json" -H "Idempotency-Key: BAD-$KEY" -d "$BODY"
curl -sS -D - -o /dev/null -X POST "$BASE/orders" \
  -H "Content-Type: application/json" -H "Idempotency-Key: FAIL-$KEY" -d "$BODY"
```

Expected, in order: `202`, `409`, then `428`, `409`, `200` with `ETag: W/"2"`. The last two posts are `202`. In PowerShell the `If-Match` quotes get stripped; pass that header from a curl config file.

---

## Web

[pharma-sap.pages.dev](https://pharma-sap.pages.dev) is a static console. It does not create the order itself. It signs in, sends one `POST`, and shows what came back.

You pick a lab account (`operador@pharma.com` or `auditor@pharma.com`, password `pharma123`). The password is not stored. The bearer token and the profile stay in `localStorage`. `/health` stays public. `/orders` needs the token. A flag switches the chrome between English and Spanish; API codes and error details stay as the server wrote them.

Send order posts one body and one `Idempotency-Key`. The button holds the draft as creation pending until the API answers. `202` starts a poll. The ETag card waits for the etag the worker stored, then `PATCH` sends `If-Match`. A second click with the same key, while the worker is still in flight, is a `409`.

Under the form, the replay walks the same path as the diagrams: client, edge, API, Redis, Postgres, worker, SAP mock, audit. Start, previous, next, end and play step through it. Arrow keys do the same while the replay has focus. A duration is printed only when this browser measured it. Nginx, the API and Redis say "inside the 202". Postgres is the round trip of that `POST`. The worker and the mock are the time until the poll sees the next status. Audit says "no probe". The Local / Cloud switch only renames the boxes. The request id on the card is the same `X-Request-ID` the API logs.

![The console after a 202: the ETag card and the replay stopped on a reached step](docs/console.png)

The edge card prints LCP, CLS and INP when this browser reports them. Those figures are that visit. There is no lab score in the repo.

There is no SSR. The token, the order and the replay live in the browser, so Pages serves one HTML file. The file names the page, the CSS uses system fonts, and React paints `#root` after the module loads. Cards, inputs and the pipeline boxes are memoized. Hashed files in `/assets` cache for a year. `index.html` is revalidated. Responses send `nosniff` and a strict referrer policy. Cloudflare compresses with Brotli on the free plan.

React Query owns the idempotency key, the order poll, the health check and the replay facts. Dev traffic goes through the Vite proxy to `http://localhost`, so the browser stays same-origin. The production build calls `https://pharma-sap.onrender.com`. Render allows `https://pharma-sap.pages.dev` and its preview hosts.

```bash
cd frontend
npm install
npm run dev
npx playwright install chromium
npm run e2e
```

`npm run e2e` opens the live console and places one real order. The first call after idle waits on the free-tier wake-up. `E2E_BASE_URL` points the suite somewhere else.

Pages project: root `frontend`, build `npm run build`, output `dist`. This Pages project is a direct upload, so a push to `main` redeploys the API on Render and does not rebuild the console.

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
