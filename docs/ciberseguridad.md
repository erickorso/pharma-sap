# Ciberseguridad — solo al final, si sobra tiempo

No es una fase. El núcleo (outbox, SAP, Nginx, Locust) va primero. Esto es el camino de las capturas, por si al cerrar el lab da para una capa de seguridad sobre el mismo proyecto.

## Camino

1. **Google Cybersecurity Certificate** (Coursera) y **CompTIA Security+**.
2. **GRC Mastery**, con **ISO 27001 Lead Auditor** incluido (ISO/IEC 27001:2022).
3. **TryHackMe SAL1** y, de nuevo, **CompTIA Security+**.

## Dónde encajaría aquí

- Security+: auth del API, secretos, TLS en Nginx, superficie del worker y de Redis.
- ISO 27001: `audit_logs` append-only, idempotencia y trazabilidad como control, no como feature suelta.
- SAL1: probar el mock y la API (401, 400, 503, ráfaga de la misma `Idempotency-Key`) como ejercicio, sin abrir nada fuera de este lab.
