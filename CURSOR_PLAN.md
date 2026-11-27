# Plan Cursor: simulación enterprise ERP (pharma)

Fuente de verdad. `CURSOR_BLUEPRINT.md` queda como contexto histórico. El contrato SAP es `docs/sap/OrderManagementV3.json` (OpenAPI 3.0.1, Orders **3.1.8**).

No hay global account BTP ni service key. No llamar a `api.*.oms.cloud.sap` como si fuera nuestro tenant. Esos hosts responden `401 Invalid JWT` y ahí se acaba el acceso real.

## Objetivo

Simular un borde ERP lo bastante fiel para medir, en local y con la misma imagen desplegada:

- comunicación con el ERP (primero SAP mock, después Odoo real)
- idempotencia estricta (cero pedidos duplicados)
- auditoría inmutable
- caché
- concurrencia (RPS, P95/P99, 409 bajo la misma key)
- resiliencia (latencia, 428, 409 de ETag, 500/503 y reintento)

## Decisiones que no se reabren

1. **Ports & Adapters.** Un puerto `ErpPort`. `SapAdapter` ahora. `OdooAdapter` en la Fase 5. El núcleo no importa WireMock ni Odoo.
2. **Dos estados distintos.** El nuestro (`CREATION_PENDING` → `IN_TRANSFER` → `TRANSFER_SUCCESSFUL|TRANSFER_FAILED`) vive en Postgres. El de SAP es el que devuelve el mock. El contrato dice que SAP crea la orden ya en `IN_TRANSFER`, no en `CREATION_PENDING`.
3. **Idempotencia es nuestra.** `POST /orders` exige `idempotency_key` (máx. 50). Se persiste en `idempotency_records` con índice único. `COMPLETED` → replay del payload. `PROCESSING` → `409`. Esa key se mapea al `businessObjectId` de SAP.
4. **URL del mock = forma del host real**, no la doble versión del fichero OpenAPI. El spec declara servers `…/salesordermanagement/v3` y paths `/v3/orders`; los ejemplos y el header `Location` usan `/orders/{id}`. El mock expone:

   `http://sap-mock:8080/salesordermanagement/v3/orders`

   `SAP_BASE_URL` cambia de mock a tenant sin tocar código. Si algún día hay service key, el mismo adaptador apunta a `https://api.eu20.oms.cloud.sap/salesordermanagement/v3`.
5. **Mismo artefacto local y cloud.** `sap-mocks/Dockerfile` copia los mappings. Compose en local; la misma imagen en Render/Koyeb.
6. **Auth del mock.** Sin `Authorization` → `401` y cuerpo `Invalid JWT`, igual que el edge real. En local vale `Bearer dev`. No inventar OAuth hasta tener service key.
7. **El mock no tiene estado por pedido** (WireMock no aísla escenarios bajo concurrencia). El ciclo de polling es determinista y paralelo:
   - `GET` sin `X-Poll-Attempt`, o con valor `1` → `IN_TRANSFER`
   - `X-Poll-Attempt` ≥ 2 → `TRANSFER_SUCCESSFUL`
   - `X-Mock-Scenario: hold` → `TRANSFER_ON_HOLD`
   - `businessObjectId` con prefijo `FAIL-` → `503`
   - prefijo `BAD-` → `400`
   Esos dos headers son del laboratorio. El adaptador solo los envía si `SAP_MOCK_HOOKS=true`.
8. **Contrato de nuestra API, no del mock SAP.** Éxito: sobre `{success, data, error: null, meta}`. Error: el mismo sobre con `success: false` y `error` en forma Problem Details (RFC 9457, sucesor del 7807): `type`, `title`, `status`, `detail`, `instance`, más `code` e `invalid_params`. `Content-Type` de error: `application/problem+json`. El mock de SAP sigue respondiendo `{id, displayId}` o `{error:{code,message,status}}`. El adaptador traduce eso a nuestro error; no se filtra el cuerpo de SAP.
9. **`correlation_id` nace en middleware**, no en un `default_factory` del modelo. Se lee `X-Correlation-ID` (o se genera), se guarda en `request.state`, se devuelve en el header y dentro de `meta`. Así el body y el log son el mismo id.

## Stack

Next.js (App Router) + Tailwind + TanStack Query v5. FastAPI 3.11, Pydantic v2, SQLAlchemy. Celery + Redis. PostgreSQL 16. Nginx. WireMock 3.9. Locust. Grafana LGTM al cerrar el núcleo, no antes. Odoo oficial en Docker solo en la Fase 5.

## Estructura

```text
pharma-sap/
├── CURSOR_PLAN.md
├── docker-compose.yml
├── .env.example
├── docs/sap/OrderManagementV3.json
├── gateway/nginx.conf
├── sap-mocks/
│   ├── Dockerfile
│   └── mappings/
├── backend/app/
│   ├── main.py
│   ├── config.py
│   ├── database.py
│   ├── models/
│   ├── core/              # exceptions.py, handlers.py, responses.py
│   ├── schemas/           # response.py (sobre + Problem Details)
│   ├── adapters/          # erp_port.py, sap_adapter.py, odoo_adapter.py
│   ├── services/
│   └── worker.py
├── frontend/
└── load-tests/locustfile.py
```

## Fase 0 — Mock SAP (esta). Hecho cuando curl pasa

Servicio `sap-mock` en Compose (`wiremock/wiremock:3.9.1`, `--global-response-templating`, puerto `8080`). Imagen propia para cloud.

Stubs, en este orden de prioridad:

| Caso | Resultado |
|---|---|
| Sin `Authorization` | `401` `Invalid JWT` |
| `POST` con `businessObjectId` `FAIL-*` | `503`, código `1000-011`, delay 1 s |
| `POST` con `BAD-*` | `400` |
| `POST` resto | `202`, delay 2,5 s, `Location: /orders/{request.id}`, body `{id, displayId}`. `id` y `Location` son el mismo UUID |
| `GET` poll ≥ 2 | `200`, `TRANSFER_SUCCESSFUL`, `ETag: W/"1"`, `centralorder-api-version: 3.1.8` |
| `GET` + `X-Mock-Scenario: hold` | `200`, `TRANSFER_ON_HOLD` |
| `GET` resto | `200`, `IN_TRANSFER`, mismo ETag |
| `PATCH` sin `If-Match` | `428`, código `1001-003` |
| `PATCH` con `If-Match` distinto de `W/"1"` | `409` |
| `PATCH` con `If-Match: W/"1"` | `200`, `ETag: W/"2"` |

Verificación desde el host (todas deben cumplirse antes de la Fase 1):

```bash
curl -sS -D - -o NUL -X POST http://localhost:8080/salesordermanagement/v3/orders -H "Content-Type: application/json" -d "{\"businessObjectId\":\"abc\"}"
curl -sS -D - -X POST http://localhost:8080/salesordermanagement/v3/orders -H "Authorization: Bearer dev" -H "Content-Type: application/json" -d "{\"businessObjectId\":\"ord-1\",\"market\":{\"marketId\":\"ES01\"}}"
curl -sS -D - -X POST http://localhost:8080/salesordermanagement/v3/orders -H "Authorization: Bearer dev" -H "Content-Type: application/json" -d "{\"businessObjectId\":\"FAIL-1\"}"
curl -sS -D - http://localhost:8080/salesordermanagement/v3/orders/15242b11-f982-4e88-ae02-998d820f4e0d -H "Authorization: Bearer dev"
curl -sS -D - http://localhost:8080/salesordermanagement/v3/orders/15242b11-f982-4e88-ae02-998d820f4e0d -H "Authorization: Bearer dev" -H "X-Poll-Attempt: 2"
curl -sS -D - -X PATCH http://localhost:8080/salesordermanagement/v3/orders/15242b11-f982-4e88-ae02-998d820f4e0d -H "Authorization: Bearer dev" -H "Content-Type: application/json" -d "{}"
curl -sS -D - -X PATCH http://localhost:8080/salesordermanagement/v3/orders/15242b11-f982-4e88-ae02-998d820f4e0d -H "Authorization: Bearer dev" -H "If-Match: W/\"9\"" -H "Content-Type: application/json" -d "{}"
curl -sS -D - -X PATCH http://localhost:8080/salesordermanagement/v3/orders/15242b11-f982-4e88-ae02-998d820f4e0d -H "Authorization: Bearer dev" -H "If-Match: W/\"1\"" -H "Content-Type: application/json" -d "{}"
```

En PowerShell las comillas de `If-Match` se pierden (`W/1` en vez de `W/"1"`). Para ese caso usar `curl -K` con `header = "If-Match: W/\"1\""`.

Esperado, en orden: `401`, `202` + `Location`, `503`, `200 IN_TRANSFER`, `200 TRANSFER_SUCCESSFUL`, `428`, `409`, `200`.

## Fase 1 — Núcleo

`POST /orders` exige el header `Idempotency-Key` (máx. 50). Inserta el pedido en `CREATION_PENDING`, la fila de idempotencia en `PROCESSING` y una fila en `order_outbox`. Responde **HTTP 202** con el sobre. No llama a SAP. La misma key en `PROCESSING` responde `409`. `COMPLETED` con el mismo cuerpo hace replay (`Idempotency-Status: replayed`). Otro cuerpo con la misma key responde `409`. `audit_logs` rechaza `UPDATE` y `DELETE`. El worker y Celery siguen en la Fase 2: consumen `order_outbox` y pasan el pedido a `IN_TRANSFER`.

Errores de esta API (no los de SAP):

| Caso | HTTP | code |
|---|---|---|
| Cuerpo inválido | 422 | `1000-VAL` |
| Key en `PROCESSING` | 409 | `1001-409` |
| `If-Match` ausente o viejo | 428 / 409 | `1001-428` / `1001-409` |
| No existe | 404 | `1000-404` |
| No controlado | 500 | `1000-500` (sin stack en el body) |

Replay de idempotencia: mismo `data` y mismo status HTTP, `meta` de esta petición, header `Idempotency-Status: replayed`.

## Fase 2 — Adaptador SAP + worker

`SAPAdapter` habla con el mock (`Authorization`, `X-Correlation-ID`). El `POST /orders` no publica a Redis: deja `order_outbox` y, tras el commit, intenta encolar `outbox.process`. Si Redis no está, la fila sigue pendiente. `503`/`500`/timeout reintentan `2s, 4s, 8s` (máximo 3). `400` no reintenta y deja `TRANSFER_FAILED` (el `CHECK` no admite `CREATION_FAILED`). El éxito guarda `sap_order_id`, `displayId` y `ETag`, y pasa la idempotencia a `COMPLETED` sin cambiar el `202` original. `published_at` cierra el outbox. `PATCH /orders/{id}` exige `If-Match` igual al `etag` guardado (428 si falta, 409 si no coincide) y solo entonces reenvía el PATCH a SAP. El `etag` no tiene default: lo escribe la respuesta de SAP (`W/"1"` → `W/"2"`).

## Fase 3 — Gateway y atajo de idempotencia

Nginx (`gateway/nginx.conf`) en el puerto 80, `least_conn` entre `backend` y `backend-2`. Reenvía `X-Forwarded-For` y `X-Correlation-ID`. Los clientes no entran por el 8000.

`POST /orders` hace `SETNX` en Redis (`idempo:{key}`) antes de Postgres. Si la key ya está, responde desde Redis: `409` en `PROCESSING` o `FAILED`, replay `202` si está `COMPLETED` y el cuerpo coincide. Otro cuerpo sigue siendo `409`. Si Redis no responde, se usa solo Postgres. La fila única sigue siendo la garantía. El worker actualiza la key al cerrar el outbox.

## Fase 4 — Locust

`load/locustfile.py`. La API tiene que estar en `:8000` (`--tags` elige el escenario). `409` en la ráfaga cuenta como éxito: es el conflicto esperado. `FAIL-*` también responde `202`; el `503` lo ve el worker, no Locust.

```bash
pip install -r load/requirements.txt
locust -f load/locustfile.py --headless -u 30 -r 10 -t 30s --tags throughput --host http://localhost:8000
locust -f load/locustfile.py --headless -u 40 -r 40 -t 20s --tags burst --host http://localhost:8000
```

Al salir imprime RPS, fallos, P95 y P99. La ráfaga usa una sola `BURST_KEY`: un `202` (o replay si el worker ya cerró la key) y el resto `409`. Cero filas duplicadas lo garantiza el único de `business_object_id`.

## Fase 5 — Odoo (cuando el mock SAP ya se mide)

Contenedor oficial de Odoo. `OdooAdapter` por JSON-RPC (auth, crear orden de venta, leer estado). Mismo `ErpPort`. Se elige con `ERP_TARGET=sap|odoo`. No mezclar modelos de SAP y de Odoo en el dominio.

## Fase 6 — Motor pesado (solo si sobra tiempo)

Cola Celery aparte (`heavy`): conciliación de lotes, reproceso y tareas largas. La API no espera a ese motor. Mismas reglas de idempotencia y auditoría.

## Fuera de alcance

Service key SAP, sandbox de api.sap.com, y sustituir el mock por el tenant real. El día que exista key, solo cambia `SAP_BASE_URL` y el token.
