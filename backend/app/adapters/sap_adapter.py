from dataclasses import dataclass

import httpx

from app.config import SAP_BASE_URL, sap_authorization


class SAPTransientError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        self.status_code = status_code
        super().__init__(detail)


class SAPValidationError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        self.status_code = status_code
        super().__init__(detail)


@dataclass(frozen=True)
class SapAccepted:
    id: str
    display_id: str
    location: str


@dataclass(frozen=True)
class SapOrderState:
    id: str
    status: str
    etag: str | None


class SAPAdapter:
    def __init__(self, base_url: str | None = None, token: str | None = None, timeout: float = 10.0) -> None:
        self.base_url = (base_url or SAP_BASE_URL).rstrip("/")
        self.token = token or sap_authorization()
        self.timeout = timeout

    def _headers(self, correlation_id: str, extra: dict[str, str] | None = None) -> dict[str, str]:
        headers = {
            "Authorization": self.token,
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Accept-Encoding": "identity",
            "X-Correlation-ID": correlation_id,
        }
        if extra:
            headers.update(extra)
        return headers

    async def create_order(self, payload: dict, correlation_id: str) -> SapAccepted:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.post(
                    f"{self.base_url}/orders",
                    json=payload,
                    headers=self._headers(correlation_id),
                )
        except httpx.TimeoutException as exc:
            raise SAPTransientError(503, "timeout talking to SAP") from exc
        except httpx.TransportError as exc:
            raise SAPTransientError(503, "SAP unreachable") from exc
        if response.status_code == 202:
            body = response.json()
            return SapAccepted(
                id=str(body["id"]),
                display_id=str(body["displayId"]),
                location=response.headers.get("location", ""),
            )
        if response.status_code in {500, 503}:
            raise SAPTransientError(response.status_code, response.text[:500])
        raise SAPValidationError(response.status_code, response.text[:500])

    async def poll_order_status(self, sap_order_id: str, attempt: int, correlation_id: str) -> SapOrderState:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.get(
                    f"{self.base_url}/orders/{sap_order_id}",
                    headers=self._headers(correlation_id, {"X-Poll-Attempt": str(attempt)}),
                )
        except httpx.TimeoutException as exc:
            raise SAPTransientError(503, "timeout polling SAP") from exc
        except httpx.TransportError as exc:
            raise SAPTransientError(503, "SAP unreachable") from exc
        if response.status_code in {500, 503}:
            raise SAPTransientError(response.status_code, response.text[:500])
        if response.status_code != 200:
            raise SAPValidationError(response.status_code, response.text[:500])
        body = response.json()
        return SapOrderState(
            id=str(body["id"]),
            status=str(body["status"]),
            etag=response.headers.get("etag"),
        )

    async def patch_order(
        self,
        sap_order_id: str,
        patch_data: dict,
        if_match: str,
        correlation_id: str,
    ) -> SapOrderState:
        try:
            async with httpx.AsyncClient(timeout=self.timeout) as client:
                response = await client.patch(
                    f"{self.base_url}/orders/{sap_order_id}",
                    json=patch_data,
                    headers=self._headers(correlation_id, {"If-Match": if_match}),
                )
        except httpx.TimeoutException as exc:
            raise SAPTransientError(503, "timeout patching SAP") from exc
        except httpx.TransportError as exc:
            raise SAPTransientError(503, "SAP unreachable") from exc
        if response.status_code == 200:
            body = response.json()
            return SapOrderState(
                id=str(body.get("id", sap_order_id)),
                status=str(body.get("status", "")),
                etag=response.headers.get("etag"),
            )
        if response.status_code == 428:
            raise SAPValidationError(428, "SAP exige If-Match")
        if response.status_code == 409:
            raise SAPValidationError(409, "SAP rechazó el ETag")
        if response.status_code in {500, 503}:
            raise SAPTransientError(response.status_code, response.text[:500])
        raise SAPValidationError(response.status_code, response.text[:500])
