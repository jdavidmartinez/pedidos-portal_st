import { readBoundedJson } from "@/lib/http/bounded-json";
import { invoiceExportSchema } from "@/lib/invoices/invoice-schema";
import { createInvoiceWorkbook } from "@/lib/invoices/invoice-workbook";
import { invoiceFilename } from "@/lib/invoices/invoice-filename";
import { invoiceRouteError, requireInvoiceAdmin } from "@/lib/invoices/invoice-route";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    await requireInvoiceAdmin(request);
    const { invoice, sourceName } = invoiceExportSchema.parse(await readBoundedJson(request, 512 * 1024));
    const bytes = await createInvoiceWorkbook(invoice, sourceName);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${invoiceFilename()}"`,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return invoiceRouteError(error, "/api/admin/invoices/export");
  }
}
