import "server-only";
import ExcelJS from "exceljs";
import { invoiceReviewWarnings, type Invoice } from "./invoice-schema";

const MONEY_FORMAT = '#,##0.00';

export async function createInvoiceWorkbook(invoice: Invoice, sourceName: string) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Portal Pedidos";
  const summary = workbook.addWorksheet("Factura");
  summary.columns = [{ header: "Campo", key: "field", width: 30 }, { header: "Valor", key: "value", width: 65 }];
  const date = invoice.issueDate ? new Date(`${invoice.issueDate}T00:00:00.000Z`) : null;
  const fields: [string, string | number | Date | null][] = [
    ["Archivo de origen", sourceName], ["Proveedor", invoice.supplierName], ["NIT del proveedor", invoice.supplierTaxId],
    ["Número de factura", invoice.invoiceNumber], ["Fecha de emisión", date], ["Comprador", invoice.buyerName],
    ["NIT del comprador", invoice.buyerTaxId], ["Moneda", invoice.currency], ["Subtotal", invoice.subtotal],
    ["Impuestos", invoice.tax], ["Descuentos", invoice.discount], ["Total", invoice.total],
  ];
  fields.forEach(([field, value]) => {
    // Assign only primitives. ExcelJS writes strings as text, never as formulas
    // or hyperlinks, even when extracted content starts with =, +, - or @.
    const row = summary.addRow({ field, value });
    if (value instanceof Date) row.getCell(2).numFmt = "yyyy-mm-dd";
    else if (typeof value === "number") row.getCell(2).numFmt = MONEY_FORMAT;
  });
  const items = workbook.addWorksheet("Productos");
  items.columns = [
    { header: "Código", key: "code", width: 20 },
    { header: "Descripción", key: "description", width: 55 },
    { header: "Cantidad", key: "quantity", width: 16 },
    { header: "Unidad", key: "unit", width: 16 },
    { header: "Precio unitario", key: "unitPrice", width: 20 },
    { header: "Impuesto importe", key: "tax", width: 20 },
    { header: "Total del renglón", key: "total", width: 22 },
  ];
  invoice.items.forEach(item => items.addRow(item));
  for (const key of ["quantity", "unitPrice", "tax", "total"]) items.getColumn(key).numFmt = MONEY_FORMAT;
  items.getColumn("total").numFmt = '"$" #,##0.00';

  const review = workbook.addWorksheet("Revisión");
  review.columns = [{ header: "Observaciones de revisión", key: "warning", width: 100 }];
  review.addRow({ warning: "Datos extraídos automáticamente y revisados por el usuario antes de exportar. Contrastar con el PDF original." });
  review.addRow({ warning: "Las celdas vacías indican datos ausentes o ilegibles; no equivalen a cero. Los importes corresponden a valores transcritos, sin recálculo." });
  for (const warning of invoiceReviewWarnings(invoice)) review.addRow({ warning });

  for (const sheet of workbook.worksheets) {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: sheet.rowCount, column: sheet.columnCount } };
    sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF243746" } };
    sheet.eachRow((row, index) => {
      row.alignment = { vertical: "top", wrapText: true };
      // Explicit heights keep long OCR text readable in Excel as well as previews.
      let lines = 1;
      row.eachCell((cell, column) => {
        const width = sheet.getColumn(column).width || 20;
        if (typeof cell.value === "string") {
          lines = Math.max(lines, ...cell.value.split("\n").map(line => Math.ceil(line.length / Math.max(10, width - 4))));
        }
      });
      row.height = Math.max(26, lines * 16 + 8);
      if (index > 1 && index % 2 === 0) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F5F7" } };
    });
    sheet.pageSetup = { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
  return workbook.xlsx.writeBuffer();
}
