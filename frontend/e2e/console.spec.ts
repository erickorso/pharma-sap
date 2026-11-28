import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, fill: "Fill operator" | "Fill auditor") {
  await page.goto("/");
  await page.getByRole("button", { name: fill }).click();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Place one order. Keep one row." })).toBeVisible({
    timeout: 60_000,
  });
}

test("the flag switches the login copy to Spanish", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Español" }).click();
  await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rellenar operador" })).toBeVisible();
});

test("an operator places one order and the replay shows the request id", async ({ page }) => {
  await signIn(page, "Fill operator");
  await expect(page.getByText("Carlos Operador")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Replay" })).toBeVisible();

  await page.getByRole("button", { name: "Send order" }).click();
  await expect(page.getByText("202 accepted")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("X-Request-ID")).toContainText(/[0-9a-f]{8}-[0-9a-f]{4}-/);
});

test("an auditor reaches the same console", async ({ page }) => {
  await signIn(page, "Fill auditor");
  await expect(page.getByText("Ana Auditora")).toBeVisible();
  await expect(page.getByText("AUDITOR")).toBeVisible();
});
