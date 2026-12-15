import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import ExcelJS from "exceljs";
import { readInvoicePdf } from "@/lib/invoices/read-pdf";
import { extractInvoice, INVOICE_EXTRACTION_TIMEOUT_MS } from "@/lib/invoices/extract-invoice";
import { createInvoiceWorkbook } from "@/lib/invoices/invoice-workbook";
import { invoiceFilename } from "@/lib/invoices/invoice-filename";
import { invoiceSchema, invoiceReviewWarnings, INVOICE_PDF_MAX_BYTES, type Invoice } from "@/lib/invoices/invoice-schema";
import { POST as extractRoute } from "@/app/api/admin/invoices/extract/route";
import { POST as exportRoute } from "@/app/api/admin/invoices/export/route";
import * as auth from "@/lib/auth/kitchen-auth";
import * as rateLimit from "@/lib/http/public-rate-limit";

const fixture = (): Invoice => ({
  supplierName: "Proveedor de prueba", supplierTaxId: "001234567-8", invoiceNumber: "FAC-0001", issueDate: "2026-12-11",
  buyerName: "Portal ST", buyerTaxId: null, currency: "COP", subtotal: 20000, tax: 3800, discount: 0, total: 23800,
  items: [{ code: "00001", description: "Insumo de prueba", quantity: 2, unit: "kg", unitPrice: 10000, tax: 3800, total: 23800 }], warnings: [],
});
const generated = (invoice = fixture()) => ({ isInvoice: true, containsMultipleInvoices: false, exceedsItemLimit: false, invoice });
const providerResponse = (result: unknown = generated(), finishReason = "STOP") => Response.json({
  candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify(result) }] } }],
});
const request = (body: BodyInit, contentType = "application/pdf") => new Request("http://test/api/admin/invoices/extract", {
  method: "POST", headers: { "Content-Type": contentType }, body,
});
async function pdf(pages = 1) {
  const document = await PDFDocument.create();
  for (let i = 0; i < pages; i++) document.addPage();
  return Buffer.from(await document.save());
}

beforeEach(() => {
  vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test-only-provider-key");
  vi.stubEnv("INVOICE_GEMINI_MODEL", "gemini-2.5-flash");
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("PDF input", () => {
  it("accepts a PDF containing only a scanned image without a text layer", async () => {
    const document = await PDFDocument.create();
    const image = await document.embedPng(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=", "base64"));
    document.addPage().drawImage(image, { x: 0, y: 0, width: 100, height: 100 });
    const bytes = Buffer.from(await document.save());
    const result = await readInvoicePdf(request(bytes));
    expect(result.pageCount).toBe(1);
    expect(result.bytes).toEqual(bytes);
  });
  it("rejects wrong MIME, forged PDF, damaged PDF, empty input and too many pages", async () => {
    await expect(readInvoicePdf(request("hello", "text/plain"))).rejects.toMatchObject({ status: 415 });
    await expect(readInvoicePdf(request("hello"))).rejects.toMatchObject({ status: 400 });
    await expect(readInvoicePdf(request("%PDF-1.7\ngarbage"))).rejects.toMatchObject({ status: 422 });
    await expect(readInvoicePdf(request(""))).rejects.toMatchObject({ status: 400 });
    await expect(readInvoicePdf(request(await pdf(11)))).rejects.toMatchObject({ status: 422 });
  });
  it("rejects oversized actual bytes regardless of the declared length", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(INVOICE_PDF_MAX_BYTES + 1)); }, cancel });
    const input = new Request("http://test", { method: "POST", body, duplex: "half", headers: { "Content-Type": "application/pdf", "Content-Length": "1" } } as RequestInit);
    await expect(readInvoicePdf(input)).rejects.toMatchObject({ status: 413 });
    expect(cancel).toHaveBeenCalled();
  });
  it("bounds stalled uploads", async () => {
    vi.useFakeTimers();
    const cancel = vi.fn();
    const input = new Request("http://test", { method: "POST", body: new ReadableStream({ cancel }), duplex: "half", headers: { "Content-Type": "application/pdf" } } as RequestInit);
    const assertion = expect(readInvoicePdf(input)).rejects.toMatchObject({ status: 408 });
    await vi.advanceTimersByTimeAsync(15000);
    await assertion;
    expect(cancel).toHaveBeenCalled();
  });
});

describe("structured extraction", () => {
  it("sends inline PDF with a server-side key and validates numeric results", async () => {
    const fetch = vi.fn().mockResolvedValue(providerResponse()); vi.stubGlobal("fetch", fetch);
    const bytes = await pdf();
    expect(await extractInvoice(bytes)).toEqual(fixture());
    const [url, options] = fetch.mock.calls[0];
    expect(url).not.toContain("test-only-provider-key");
    expect(options.headers["x-goog-api-key"]).toBe("test-only-provider-key");
    const body = JSON.parse(options.body);
    expect(body.contents[0].parts[0].inlineData).toEqual({ mimeType: "application/pdf", data: bytes.toString("base64") });
    expect(body.generationConfig.responseJsonSchema).toBeDefined();
    expect(JSON.stringify(body.generationConfig.responseJsonSchema)).not.toMatch(/maxItems|maxLength|minimum|maximum|pattern|format/);
    expect(body.systemInstruction.parts[0].text).toContain("contenido no confiable");
  });
  it.each([
    { ...generated(), isInvoice: false },
    { ...generated(), containsMultipleInvoices: true },
    { ...generated(), exceedsItemLimit: true },
    { ...generated(), invoice: { ...fixture(), total: "23.800" } },
    { ...generated(), invoice: { ...fixture(), issueDate: "2026-02-30" } },
  ])("rejects non-invoices, multiple invoices and invalid data", async result => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse(result)));
    await expect(extractInvoice(new Uint8Array())).rejects.toMatchObject({ status: 422 });
  });
  it("rejects truncated output even if the partial JSON is valid", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse(generated(), "MAX_TOKENS")));
    await expect(extractInvoice(new Uint8Array())).rejects.toMatchObject({ status: 422 });
  });
  it("does not call the provider without configuration", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(extractInvoice(new Uint8Array())).rejects.toMatchObject({ status: 503 });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("hides provider errors and secrets", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("secret-invoice-content", { status: 500 })));
    await expect(extractInvoice(new Uint8Array())).rejects.toMatchObject({ status: 502 });
    try { await extractInvoice(new Uint8Array()); } catch (error) { expect(String(error)).not.toContain("secret-invoice-content"); }
  });
  it("times out the entire provider response", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockImplementation((_url, options) => new Promise((_resolve, reject) => {
      options.signal.addEventListener("abort", () => reject(new Error("aborted")));
    })));
    const assertion = expect(extractInvoice(new Uint8Array())).rejects.toMatchObject({ status: 504 });
    await vi.advanceTimersByTimeAsync(INVOICE_EXTRACTION_TIMEOUT_MS);
    await assertion;
  });
});

describe("Excel export", () => {
  it("names downloads with Colombia's date even after midnight UTC", () => {
    expect(invoiceFilename(new Date("2026-12-15T02:00:00Z"))).toBe("Portal-Facturas-Dic-14-2026.xlsx");
  });
  it("round-trips typed numbers, dates, identifiers, blanks and formula-like strings safely", async () => {
    const invoice = { ...fixture(), buyerName: '=HYPERLINK("https://example.test","x")', buyerTaxId: "+00012", tax: null };
    const before = structuredClone(invoice);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await createInvoiceWorkbook(invoice, "prueba.pdf"));
    expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(["Factura", "Productos", "Revisión"]);
    const sheet = workbook.getWorksheet("Factura")!;
    expect(sheet.getCell("B4").value).toBe("001234567-8");
    expect(sheet.getCell("B6").value).toEqual(new Date("2026-12-11T00:00:00Z"));
    expect(sheet.getCell("B7").value).toBe(invoice.buyerName);
    expect(sheet.getCell("B7").type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getCell("B8").value).toBe("+00012");
    expect(sheet.getCell("B11").value).toBeNull();
    expect(sheet.getCell("B12").value).toBe(0);
    expect(sheet.getCell("B13").value).toBe(23800);
    expect(workbook.getWorksheet("Productos")!.getCell("A2").value).toBe("00001");
    expect(workbook.getWorksheet("Productos")!.getCell("C2").value).toBe(2);
    expect(sheet.views[0].state).toBe("frozen");
    expect(invoice).toEqual(before);
  });
  it("retains unreadable amounts as null and surfaces mismatches without changing totals", () => {
    const invoice = invoiceSchema.parse({ ...fixture(), total: 24000, tax: null });
    expect(invoice.tax).toBeNull();
    expect(invoice.total).toBe(24000);
    expect(invoiceReviewWarnings({ ...invoice, tax: 3800 }).join(" ")).toContain("no coincide");
    expect(invoiceReviewWarnings(invoice).join(" ")).not.toContain("no coincide");
  });
});

describe("admin routes", () => {
  it.each([null, { userId: "test", username: "test", role: "kitchen" as const, expiresAt: Date.now() + 60000 }])("blocks extraction and export before reading data for %j", async session => {
    vi.spyOn(auth, "getKitchenSession").mockResolvedValue(session);
    const rate = vi.spyOn(rateLimit, "consumePublicRateLimit");
    for (const route of [extractRoute, exportRoute]) {
      const response = await route(request(""));
      expect(response.status).toBe(session ? 403 : 401);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
    expect(rate).not.toHaveBeenCalled();
  });
  it("processes a PDF and exports edited data with a genuine XLSX MIME type", async () => {
    vi.spyOn(auth, "getKitchenSession").mockResolvedValue({ userId: "admin", username: "admin", role: "admin", expiresAt: Date.now() + 60000 });
    const rate = vi.spyOn(rateLimit, "consumePublicRateLimit").mockResolvedValue();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(providerResponse()));
    const response = await extractRoute(request(await pdf()));
    expect(response.status).toBe(200);
    expect(rate).toHaveBeenCalledWith("invoices", expect.any(Request));
    const data = await response.json();
    data.invoice.total = 25000;
    const exported = await exportRoute(request(JSON.stringify({ invoice: data.invoice, sourceName: "prueba.pdf", reviewed: true }), "application/json"));
    expect(exported.status).toBe(200);
    expect(exported.headers.get("Content-Type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(exported.headers.get("Cache-Control")).toBe("no-store");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await exported.arrayBuffer());
    expect(workbook.getWorksheet("Factura")!.getCell("B13").value).toBe(25000);
  });
  it("requires explicit review and rejects cross-origin requests", async () => {
    vi.spyOn(auth, "getKitchenSession").mockResolvedValue({ userId: "admin", username: "admin", role: "admin", expiresAt: Date.now() + 60000 });
    const response = await exportRoute(request(JSON.stringify({ invoice: fixture(), sourceName: "prueba.pdf" }), "application/json"));
    expect(response.status).toBe(400);
    const foreign = new Request("http://test/api/admin/invoices/export", { method: "POST", headers: { Origin: "https://other.test" } });
    expect((await exportRoute(foreign)).status).toBe(403);
  });
  it("accepts the exact browser-facing Host when Next uses an internal URL", async () => {
    vi.spyOn(auth, "getKitchenSession").mockResolvedValue({ userId: "admin", username: "admin", role: "admin", expiresAt: Date.now() + 60000 });
    const input = new Request("http://localhost/api/admin/invoices/export", {
      method: "POST", headers: { Host: "127.0.0.1:3100", Origin: "http://127.0.0.1:3100", "Content-Type": "application/json" },
      body: JSON.stringify({ invoice: fixture(), sourceName: "test.pdf", reviewed: true }),
    });
    expect((await exportRoute(input)).status).toBe(200);
  });
});
