import { expect, test } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import ExcelJS from "exceljs";
import { readFile } from "node:fs/promises";
import { E2E_ADMIN_USERNAME, E2E_KITCHEN_USERNAME, E2E_PASSWORD } from "./test-identity";

test("el administrador revisa una lectura y descarga sus correcciones como Excel", async ({ page }) => {
  // Substitute only the external-reading boundary. The export request, admin
  // session and XLSX generation use the actual server and isolated test DB.
  await page.route("**/api/admin/invoices/extract", route => route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({ pageCount: 1, invoice: {
      supplierName: "Proveedor de prueba", supplierTaxId: "000123-4", invoiceNumber: "TEST-0001", issueDate: "2026-12-11",
      buyerName: "Restaurante de prueba", buyerTaxId: null, currency: "COP", subtotal: 20000, tax: 3800, discount: 0, total: 23800,
      items: [{ code: "00001", description: "Insumo de prueba", quantity: 2, unit: "kg", unitPrice: 10000, tax: 3800, total: 23800 }], warnings: [],
    } }),
  }));
  await page.goto("/admin/facturas");
  await expect(page).toHaveURL(/\/cocina\/login\?next=\/admin\/facturas$/);
  await page.getByLabel("Usuario", { exact: true }).fill(E2E_ADMIN_USERNAME);
  await page.getByLabel("Contraseña", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/admin\/facturas$/);
  const pdf = await PDFDocument.create(); pdf.addPage();
  await page.getByLabel("Factura PDF", { exact: true }).setInputFiles({ name: "prueba.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()) });
  await page.getByRole("button", { name: "Extraer datos", exact: true }).click();
  await expect(page.getByLabel("NIT del proveedor", { exact: true })).toHaveValue("000123-4");
  const lineTotal = page.getByLabel("Total renglón, producto 1", { exact: true });
  await expect(lineTotal).toHaveValue("23.800");
  await expect(lineTotal.locator("..")).toContainText("$");
  await lineTotal.focus();
  await expect(lineTotal).toHaveValue("23800");
  await lineTotal.fill("23800.50");
  await lineTotal.blur();
  await expect(lineTotal).toHaveValue("23.800,5");
  const downloadButton = page.getByRole("button", { name: "Descargar Excel", exact: true });
  await expect(downloadButton).toBeDisabled();
  const reviewed = page.getByRole("checkbox");
  await reviewed.check();
  await page.getByLabel("Total", { exact: true }).fill("25000");
  await expect(reviewed).not.toBeChecked();
  await expect(page.getByText("Subtotal + impuestos", { exact: false })).toBeVisible();
  await reviewed.check();
  const downloaded = page.waitForEvent("download");
  await downloadButton.click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toMatch(/^Portal-Facturas-[A-Z][a-z]{2}-\d{1,2}-\d{4}\.xlsx$/);
  const path = await file.path();
  const workbook = new ExcelJS.Workbook();
  const bytes = await readFile(path!);
  await workbook.xlsx.load(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  expect(workbook.getWorksheet("Factura")!.getCell("B13").value).toBe(25000);
  expect(workbook.getWorksheet("Factura")!.getCell("B4").value).toBe("000123-4");
  expect(workbook.getWorksheet("Productos")!.getCell("G2").value).toBe(23800.5);
  expect(workbook.getWorksheet("Productos")!.getCell("G2").numFmt).toBe('"$" #,##0.00');
  await page.screenshot({ path: test.info().outputPath("facturas-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(downloadButton).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
  await page.screenshot({ path: test.info().outputPath("facturas-mobile.png"), fullPage: true });
});

test("el rol cocina no puede acceder al conversor ni a sus endpoints", async ({ page }) => {
  await page.goto("/cocina/login");
  await page.getByLabel("Usuario", { exact: true }).fill(E2E_KITCHEN_USERNAME);
  await page.getByLabel("Contraseña", { exact: true }).fill(E2E_PASSWORD);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
  await expect(page).toHaveURL(/\/cocina$/);
  await page.goto("/admin/facturas");
  await expect(page).toHaveURL(/\/cocina$/);
  for (const endpoint of ["extract", "export"]) {
    const status = await page.evaluate(async endpoint => (await fetch(`/api/admin/invoices/${endpoint}`, { method: "POST" })).status, endpoint);
    expect(status).toBe(403);
  }
});
