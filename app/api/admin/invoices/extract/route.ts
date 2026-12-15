import { consumePublicRateLimit } from "@/lib/http/public-rate-limit";
import { readInvoicePdf } from "@/lib/invoices/read-pdf";
import { extractInvoice } from "@/lib/invoices/extract-invoice";
import { invoiceRouteError, requireInvoiceAdmin } from "@/lib/invoices/invoice-route";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    await requireInvoiceAdmin(request);
    await consumePublicRateLimit("invoices", request);
    const { bytes, pageCount } = await readInvoicePdf(request);
    const invoice = await extractInvoice(bytes);
    return Response.json({ invoice, pageCount }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return invoiceRouteError(error, "/api/admin/invoices/extract");
  }
}
