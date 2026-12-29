import { expect, test } from "@playwright/test";
import { neon } from "@neondatabase/serverless";
import { getTestDatabaseUrl } from "../../scripts/lib/test-database-environment.cjs";
import { E2E_ADMIN_USERNAME, E2E_KITCHEN_USERNAME, E2E_PASSWORD } from "./test-identity";

test("el administrador cambia el WhatsApp y el menú usa el valor guardado tras recargar", async ({ page }) => {
  const sql = neon(getTestDatabaseUrl());
  const [original] = await sql`SELECT whatsapp_number, updated_at, updated_by FROM restaurant_settings WHERE id = 1`;
  try {
    await page.goto("/cocina/login?next=/admin");
    await page.getByLabel("Usuario", { exact: true }).fill(E2E_ADMIN_USERNAME);
    await page.getByLabel("Contraseña", { exact: true }).fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Iniciar sesión" }).click();
    await expect(page).toHaveURL(/\/admin$/);
    const settings = page.getByRole("region", { name: "Configuración del restaurante" });
    const number = settings.getByLabel("WhatsApp del restaurante", { exact: true });
    await expect(number).toBeEnabled();
    await number.fill("+57 300 123 4567");
    await expect(settings.getByRole("link", { name: "Probar número ingresado" })).toHaveAttribute("href", /^https:\/\/wa.me\/573001234567\?/);
    await settings.getByRole("button", { name: "Guardar WhatsApp", exact: true }).click();
    await expect(settings.getByRole("status")).toContainText("Número guardado");
    await page.reload();
    await expect(number).toHaveValue("+57 300 123 4567");
    await page.screenshot({ path: test.info().outputPath("restaurant-settings.png"), fullPage: false });
    await page.goto("/menu");
    const contact = page.getByRole("link", { name: "Hablar con el restaurante por WhatsApp", exact: true });
    await expect(contact).toHaveAttribute("href", /^https:\/\/wa.me\/573001234567\?/);
    await expect(contact).toContainText("+57 300 123 4567");
    await page.reload();
    await expect(contact).toHaveAttribute("href", /^https:\/\/wa.me\/573001234567\?/);
  } finally {
    await sql`UPDATE restaurant_settings SET whatsapp_number=${original.whatsapp_number}, updated_at=${original.updated_at}, updated_by=${original.updated_by} WHERE id=1`;
  }
});

test("cocina no puede leer ni modificar la configuración administrativa", async ({ page }) => {
  await page.goto("/cocina/login");
  await page.getByLabel("Usuario", { exact: true }).fill(E2E_KITCHEN_USERNAME);
  await page.getByLabel("Contraseña", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/cocina$/);
  for (const method of ["GET", "PATCH"]) {
    const status = await page.evaluate(async method => (await fetch("/api/admin/restaurant-settings", {
      method, headers: { "Content-Type": "application/json" }, ...(method === "PATCH" ? { body: JSON.stringify({ whatsappNumber: "+573001234567" }) } : {}),
    })).status, method);
    expect(status).toBe(403);
  }
});

test("un fallo de contacto no muestra el número anterior ni impide consultar el menú", async ({ page }) => {
  await page.route("**/api/restaurant-settings", route => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "No disponible" }) }));
  await page.route("**/api/menu", route => route.fulfill({ contentType: "application/json", body: JSON.stringify({ categories: [{ name: "Prueba", products: [{ id: "test", slug: "test", name: "Producto de prueba", description: "Prueba", individualPrice: 1000, comboPrice: null, imageUrl: "/images/Logo-Portal.png" }] }], campaign: null }) }));
  await page.goto("/menu");
  await expect(page.getByRole("heading", { name: "Producto de prueba", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Hablar con el restaurante por WhatsApp", exact: true })).toHaveCount(0);
});
