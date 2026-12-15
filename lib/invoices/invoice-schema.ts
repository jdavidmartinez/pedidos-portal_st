import { z } from "zod";

export const INVOICE_PDF_MAX_BYTES = 3 * 1024 * 1024;
export const INVOICE_MAX_PAGES = 10;
export const INVOICE_MAX_ITEMS = 100;
const text = z.string().trim().max(500).nullable();
const amount = z.number().finite().min(0).max(1e12).nullable();

export const invoiceItemSchema = z.object({
  code: text,
  description: z.string().trim().min(1).max(1000),
  quantity: amount,
  unit: text,
  unitPrice: amount,
  tax: amount,
  total: amount,
});

export const invoiceSchema = z.object({
  supplierName: text,
  supplierTaxId: text,
  invoiceNumber: text,
  issueDate: z.iso.date().nullable(),
  buyerName: text,
  buyerTaxId: text,
  currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  subtotal: amount,
  tax: amount,
  discount: amount,
  total: amount,
  items: z.array(invoiceItemSchema).max(INVOICE_MAX_ITEMS),
  warnings: z.array(z.string().trim().min(1).max(500)).max(20),
});

export const invoiceExtractionSchema = z.object({
  isInvoice: z.boolean(),
  containsMultipleInvoices: z.boolean(),
  exceedsItemLimit: z.boolean(),
  invoice: invoiceSchema,
});

export const invoiceExportSchema = z.object({
  sourceName: z.string().trim().min(1).max(255),
  reviewed: z.literal(true),
  invoice: invoiceSchema,
});

export type Invoice = z.infer<typeof invoiceSchema>;
export type InvoiceItem = z.infer<typeof invoiceItemSchema>;

// Never replace an unreadable amount with zero or calculate missing source data.
export function invoiceReviewWarnings(invoice: Invoice): string[] {
  const warnings = [...invoice.warnings];
  if (!invoice.supplierName) warnings.push("Falta el nombre del proveedor.");
  if (!invoice.invoiceNumber) warnings.push("Falta el número de factura.");
  if (!invoice.issueDate) warnings.push("Falta la fecha de emisión.");
  if (!invoice.currency) warnings.push("La moneda no está identificada.");
  if (invoice.total === null) warnings.push("El total no se pudo leer.");
  if (!invoice.items.length) warnings.push("No se identificó el detalle de productos.");
  if (invoice.items.some(item => item.quantity === null || item.unitPrice === null || item.total === null)) {
    warnings.push("Hay productos con cantidades o valores pendientes de revisión.");
  }
  // Only compare when every component is explicitly present. Other charges,
  // withholdings and tax-inclusive prices can require manual interpretation.
  if (invoice.subtotal !== null && invoice.tax !== null && invoice.discount !== null && invoice.total !== null
    && Math.abs(invoice.subtotal + invoice.tax - invoice.discount - invoice.total) > 1) {
    warnings.push("Subtotal + impuestos − descuentos no coincide con el total. Revisa otros cargos o retenciones en el PDF.");
  }
  return [...new Set(warnings)];
}
