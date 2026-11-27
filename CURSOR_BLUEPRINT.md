# Contexto y Arquitectura del Proyecto: Pharma SAP Order Management Hub

> Sustituido por `CURSOR_PLAN.md`. No hay tenant SAP BTP: la frontera ERP es un mock WireMock (Fase 0). Odoo y el motor pesado van después.

Actúa como un **Principal Fullstack & Cloud Architect** especializado en integraciones empresariales críticas para el sector farmacéutico. Vamos a construir un laboratorio de grado de producción llamado **`pharma-fullstack-lab`**.

## 1. Objetivo del Proyecto y Stack Tecnológico
Construir una plataforma fullstack resiliente que reciba pedidos farmacéuticos, garantice **idempotencia estricta**, procese operaciones de forma **asíncrona** contra **SAP Order Management Foundation (v3.1.8)** y exponga **observabilidad distribuida end-to-end**. El proyecto debe funcionar **100% gratis tanto en local (Docker Compose) como desplegado en la nube**.

* **Frontend:** Next.js 14+ (App Router), TypeScript, Tailwind CSS, `@tanstack/react-query` (v5).
* **API Gateway / Reverse Proxy:** Nginx (enrutamiento `/api`, `/auth`, `/` y Rate Limiting).
* **Backend API:** Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy (Async), HTTPX.
* **Procesamiento Asíncrono & Colas:** Celery + Redis.
* **Base de Datos:** PostgreSQL 16 (Tablas: `pharma_orders`, `idempotency_records`, `audit_logs`).
* **IAM / Autenticación:** Keycloak (OAuth2/OIDC en local) / Mock JWT compatible con producción.
* **Integración ERP (SAP):** WireMock simulando el contrato oficial OpenAPI 3.0.1 de **SAP Order Management Foundation v3.1.8**.
* **Observabilidad:** OpenTelemetry (autoinstrumentación) + Stack Grafana LGTM (`grafana/otel-lgtm`: Prometheus, Loki, Tempo, Grafana).

---

## 2. Reglas de Arquitectura y Contrato SAP (Obligatorias)

1. **Idempotencia Estricta:**
   * Todo `POST /orders` requiere un `idempotency_key` único.
   * Si la llave ya está en estado `COMPLETED`, retornar inmediatamente el payload cacheado (`200`/`202`).
   * Si está en estado `PROCESSING`, retornar `409 Conflict`.
   * Mapear `idempotency_key` al campo nativo **`businessObjectId`** (máx. 50 caracteres) de SAP.
2. **Patrón Asíncrono (`202 Accepted` + Polling):**
   * El endpoint `POST /orders` guarda la orden en PostgreSQL en estado `CREATION_PENDING`, encola la tarea en Celery/Redis y responde inmediatamente `HTTP 202 Accepted` con `{ "order_id": "uuid", "status": "CREATION_PENDING" }`.
   * El Frontend utiliza `@tanstack/react-query` (`useQuery` con `refetchInterval`) haciendo polling a `GET /orders/{order_id}` hasta alcanzar un estado terminal (`TRANSFER_SUCCESSFUL` o `TRANSFER_FAILED`).
3. **Contrato Oficial SAP Order Management v3.1.8:**
   * Endpoint destino: `POST /v3/orders` (simulado en WireMock con latencia de 3000ms).
   * Respuesta esperada de SAP: `HTTP 202 Accepted` con header `Location` y body `{ "id": "uuid", "displayId": 30696011911401472 }`.
   * Estados oficiales del ciclo de vida: `CREATION_PENDING` $\rightarrow$ `IN_TRANSFER` $\rightarrow$ `TRANSFER_SUCCESSFUL` (o `TRANSFER_FAILED` / `TRANSFER_ON_HOLD`).
   * Concurrencia optimista en actualizaciones (`PATCH`): uso de headers `ETag` e `If-Match` (`409 Conflict` en colisión).
4. **Trazabilidad y Cumplimiento Farmacéutico (Audit Logs):**
   * Cada creación o cambio de estado registra una entrada inmutable en `audit_logs` con `entity_name`, `entity_id`, `action`, `actor`, `old_state` y `new_state`.
5. **Resiliencia:**
   * El worker de Celery debe implementar reintentos con *Exponential Backoff* (`2s, 4s, 8s`) ante fallos `503`/`500` de SAP.
6. **Portabilidad Local vs. Nube (Twelve-Factor App):**
   * Toda configuración (DB, Redis, SAP URL, OTLP Endpoint, Auth) se controla exclusivamente por variables de entorno para desplegar sin cambios en Vercel (Front), Render/Koyeb (Back), Neon (DB), Upstash (Redis) y Grafana Cloud.

---

## 3. Estructura de Directorios Objetivo

```text
pharma-fullstack-lab/
├── .cursorrules                 # Copia las reglas de la sección 2 aquí
├── docker-compose.yml           # Orquestación de los 9 servicios
├── gateway/
│   └── nginx.conf               # Reverse proxy y rate limiting
├── sap-mocks/
│   └── create-order.json        # Mapeo WireMock para POST /v3/orders
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── main.py              # FastAPI, endpoints, idempotencia, CORS
│       ├── models.py            # SQLAlchemy models (PharmaOrder, IdempotencyRecord, AuditLog)
│       ├── schemas.py           # Pydantic schemas (Request/Response + SAP v3 payload)
│       ├── worker.py            # Celery worker + HTTPX client hacia SAP + AuditLog
│       └── telemetry.py         # Configuración OpenTelemetry
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   └── src/
│       ├── app/
│       │   ├── layout.tsx       # QueryClientProvider wrapper
│       │   └── page.tsx         # Dashboard principal
│       ├── components/
│       │   ├── OrderForm.tsx    # Formulario con generación automática de UUID idempotency_key
│       │   └── OrderTracker.tsx # Polling en vivo con TanStack Query v5 + Timeline de estados
│       └── lib/
│           └── api.ts           # Cliente tipado hacia /api
├── docs/
│   └── ADR-001-idempotencia-sap.md
└── test_services.py             # Script de pruebas E2E
```

---

## 4. Prompt de Ejecución Inicial para Cursor (Copia y Pega en Composer / Chat)

> **Instrucción para Cursor:**
> "Lee el archivo `CURSOR_BLUEPRINT.md`. Vamos a construir este proyecto paso a paso manteniendo estricto cumplimiento de las reglas de arquitectura, tipado fuerte y configuración por variables de entorno.
>
> **Fase 1 (Infraestructura y Backend):**
> 1. Genera los archivos de infraestructura: `docker-compose.yml`, `gateway/nginx.conf` y `sap-mocks/create-order.json`.
> 2. Genera el backend completo en `backend/` (`Dockerfile`, `requirements.txt`, `app/models.py`, `app/schemas.py`, `app/worker.py`, `app/main.py`) asegurando compatibilidad con OpenTelemetry (`opentelemetry-instrument`) y soporte CORS para el frontend.
>
> Cuando termines la Fase 1 y me confirmes que los archivos están creados, pasaremos a la **Fase 2 (Frontend Next.js + TanStack Query v5)** y la **Fase 3 (Mejoras Senior: Simulación de fallos 503 en WireMock, Audit Log automático por eventos SQLAlchemy y documentación ADR)**."
