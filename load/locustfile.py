import os
import uuid
from collections import Counter

from locust import HttpUser, between, events, tag, task

BURST_KEY = os.environ.get("BURST_KEY") or f"burst-{uuid.uuid4().hex[:12]}"
BODY = {
    "customer_cuid": "b9a23ee0-238d-43e9-aa64-666ad1111111",
    "product_sku": "PARA-500",
    "quantity": "2.00",
    "market_id": "ES01",
}
burst_codes: Counter[str] = Counter()


def _post(user: HttpUser, key: str, name: str, accept: set[int]) -> None:
    with user.client.post(
        "/orders",
        json=BODY,
        headers={"Idempotency-Key": key, "X-Actor": "locust"},
        name=name,
        catch_response=True,
    ) as response:
        if response.status_code not in accept:
            response.failure(f"{response.status_code} {response.text[:180]}")
            return
        response.success()
        if name.startswith("POST /orders [burst]"):
            burst_codes[str(response.status_code)] += 1


class PharmaUser(HttpUser):
    wait_time = between(0.05, 0.2)

    def on_start(self) -> None:
        response = self.client.post(
            "/auth/token",
            json={"username": "operador@pharma.com", "password": "pharma123"},
            name="POST /auth/token",
        )
        token = response.json()["data"]["access_token"]
        self.client.headers["Authorization"] = f"Bearer {token}"

    @tag("throughput")
    @task(9)
    def unique_key(self) -> None:
        _post(self, f"loc-{uuid.uuid4().hex[:16]}", "POST /orders [unique]", {202})

    @tag("throughput")
    @task(1)
    def fail_cohort(self) -> None:
        _post(self, f"FAIL-{uuid.uuid4().hex[:12]}", "POST /orders [FAIL]", {202})

    @tag("burst")
    @task
    def same_key(self) -> None:
        _post(self, BURST_KEY, "POST /orders [burst]", {202, 409})


@events.quitting.add_listener
def _summary(environment, **_kwargs) -> None:
    print(f"burst_key={BURST_KEY} codes={dict(burst_codes)}")
    for entry in environment.stats.entries.values():
        if not entry.num_requests or entry.name == "Aggregated":
            continue
        p95 = entry.get_response_time_percentile(0.95)
        p99 = entry.get_response_time_percentile(0.99)
        print(
            f"{entry.name} n={entry.num_requests} fail={entry.num_failures} "
            f"rps={entry.total_rps:.1f} p95={p95:.0f}ms p99={p99:.0f}ms"
        )
