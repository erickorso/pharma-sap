<div align="center">

```
▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄▄
  PHARMA-SAP  ·  BORDE ERP  ·  IDEMPOTENCIA ESTRICTA
  Ports & Adapters  ·  Outbox  ·  Auditoría append-only
  Compose local  ·  un contenedor en Render  ·  mismo contrato
▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀
```

[![Typing SVG](https://readme-typing-svg.herokuapp.com?font=Fira+Code&weight=600&size=20&pause=1000&color=18181B&center=true&vCenter=true&width=680&lines=Idempotency-Key+%C2%B7+cero+pedidos+duplicados;Outbox+%2B+Celery+%C2%B7+el+POST+no+espera+a+SAP;Nginx+least_conn+%C2%B7+WireMock+en+la+forma+del+host+real)](https://git.io/typing-svg)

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

Por [Erick Vargas](https://github.com/erickorso) · Live: [pharma-sap.onrender.com](https://pharma-sap.onrender.com)

> Laboratorio de borde ERP. El mock habla el contrato de SAP Order Management. El núcleo no importa WireMock.

---

## Qué es

Un `POST /orders` que no puede duplicar un pedido, aunque el cliente reintente, Redis falle o SAP tarde. La API responde `202` y el worker cierra el traslado.

| | |
|---|---|
| **Problema** | Un alta contra un ERP lento. Reintento = pedido duplicado. El `202` no puede esperar al mock. |
| **Approach** | Puerto `ErpPort`. Idempotencia nuestra (`Idempotency-Key`, índice único). Outbox en el mismo commit. Celery llama a SAP. `audit_logs` rechaza `UPDATE` y `DELETE` con un trigger. |
| **Dos despliegues** | Compose (Nginx, dos APIs, worker aparte) y un solo contenedor en Render (uvicorn + mock en `127.0.0.1` + Celery). Mismo contrato HTTP. |
| **Medido** | 11 tests. `sap_order_id` en 4,2 s. `BAD-*` cierra en 1 s. `FAIL-*` (backoff) en 18 s. En Live: `/health`, `422`, `404`, `202` y `409` en `PROCESSING`. |
| **Stack** | FastAPI · SQLAlchemy · Postgres · Redis · Celery · WireMock 3.9 · Nginx |

Notas de diseño: [`CURSOR_PLAN.md`](./CURSOR_PLAN.md).

---

## Arquitectura

La API no habla con SAP. Deja tres filas y responde. El worker es el único que cruza el puerto.

```text
Cliente
  │  Idempotency-Key + X-Correlation-ID
  ▼
Nginx :80  least_conn          (en Render: el propio uvicorn)
  │
  ├─ SETNX  idempo:{key}       Redis. Si cae, manda Postgres
  ├─ pharma_orders             CREATION_PENDING
  ├─ idempotency_records       PROCESSING
  └─ order_outbox              mismo commit → 202
        │
        ▼
Celery
  └─ SapAdapter → WireMock /salesordermanagement/v3/orders
        503/500/timeout → 2s, 4s, 8s (máx. 3)
        400 → TRANSFER_FAILED, sin reintento
        ok  → sap_order_id, displayId, ETag, idempotencia COMPLETED
```

```mermaid
flowchart LR
  Cliente --> Edge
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

| Pieza | Decisión |
|---|---|
| **Idempotencia** | Nuestra. `PROCESSING` → `409`. `COMPLETED` + mismo cuerpo → replay `202` (`Idempotency-Status: replayed`). Otro cuerpo → `409`. Tope 50 caracteres. La key es el `businessObjectId` de SAP. |
| **Estados** | Los nuestros viven en Postgres: `CREATION_PENDING` → `IN_TRANSFER` → `TRANSFER_SUCCESSFUL` \| `TRANSFER_FAILED`. SAP crea ya en `IN_TRANSFER`. |
| **Atajo** | `SETNX` en Redis antes de Postgres. La fila única sigue siendo la garantía. |
| **Contrato** | Éxito `{success, data, error: null, meta}`. Error `application/problem+json` (RFC 9457) con `code`. El cuerpo de SAP no se filtra. |
| **Correlación** | `X-Correlation-ID` nace en middleware. Mismo id en el header, en `meta` y en el log. |
| **Mock** | URL con la forma del host real. Sin `Authorization` → `401 Invalid JWT`. `FAIL-*` → `503`. `BAD-*` → `400`. El día que haya tenant, cambia `SAP_BASE_URL` y el token. |

---

## Dos topologías

El laboratorio de carga y el servidor público no son el mismo dibujo. El contrato sí.

| | Local (`docker compose`, `:80`) | Render free |
|---|---|---|
| Entrada | Nginx `least_conn` | Un uvicorn en `$PORT` |
| API | `backend` + `backend-2` | Un proceso |
| Worker | Celery, concurrencia 4, contenedor propio | Celery, concurrencia 2, mismo contenedor |
| SAP | WireMock publicado en `:8080` | WireMock en `127.0.0.1:8080` |
| Postgres | `localhost:5432` | `DATABASE_URL` (Neon) |
| Redis | `localhost:6379` | `REDIS_URL` (Upstash, `rediss://`) |
| Imagen | `backend/Dockerfile` por servicio | `Dockerfile` + `start.sh` |

`start.sh` levanta uvicorn, espera a que el mock responda y arranca Celery. El mock no tiene puerto público.

Push a `main` despliega solo (`render.yaml`). No hay GitHub Actions. El plan free duerme el servicio: el primer request tras el idle paga el cold start.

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

| Caso | HTTP | code |
|---|---|---|
| Alta aceptada | 202 | — |
| Cuerpo inválido | 422 | `1000-VAL` |
| Key en `PROCESSING`, o mismo key y otro cuerpo | 409 | `1001-409` |
| Replay (`COMPLETED`, mismo cuerpo) | 202 | header `Idempotency-Status: replayed` |
| No existe | 404 | `1000-404` |
| `PATCH` sin `If-Match` | 428 | `1001-428` |
| `PATCH` con etag distinto | 409 | `1001-409` |
| No controlado | 500 | `1000-500` (sin stack) |

`PATCH /orders/{id}` solo reenvía a SAP si `If-Match` coincide con el etag guardado (`W/"1"` → `W/"2"`).

---

## Arranque

```bash
docker compose up --build
docker compose exec backend pytest
```

Cliente en `http://localhost`. Pytest dentro del contenedor de la API.

### Env

Sin `DATABASE_URL` y `REDIS_URL` el proceso no arranca. No hay fallback a localhost.

| Variable | Local | Render |
|---|---|---|
| `DATABASE_URL` | `postgresql+asyncpg://pharma:pharma123@db:5432/pharma_db` | Neon. `sslmode=require` pasa a `ssl`. El host `-pooler` desactiva el statement cache |
| `REDIS_URL` | `redis://redis:6379/0` | `rediss://…` |
| `SAP_BASE_URL` | `http://sap-mock:8080/salesordermanagement/v3` | `http://127.0.0.1:8080/salesordermanagement/v3` |
| `SAP_MOCK_TOKEN` | `Bearer mock-enterprise-jwt-token` | igual, en `render.yaml` |
| `SAP_RETRY_BASE` / `SAP_MAX_RETRIES` | `2` / `3` | igual |

Plantilla: [`.env.example`](./.env.example). En Render, `DATABASE_URL` y `REDIS_URL` van en el dashboard (`sync: false`).
