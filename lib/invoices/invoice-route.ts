import "server-only";
import { ZodError } from "zod";
import { getKitchenSession, hasRole, KitchenAuthConfigError } from "@/lib/auth/kitchen-auth";
import { DatabaseNotConfiguredError } from "@/lib/db/neon";
import { RequestError, requestErrorResponse } from "@/lib/http/request-error";
import { reportOperationalError } from "@/lib/observability/server";

export async function requireInvoiceAdmin(request: Request) {
  const session = await getKitchenSession();
  if (!session) throw new RequestError("Inicia sesión para procesar facturas.", 401);
  if (!hasRole(session, ["admin"])) throw new RequestError("Solo el administrador puede procesar facturas.", 403);
  const origin = request.headers.get("origin");
  if (origin) {
    let sameOrigin = false;
    try {
      const source = new URL(origin);
      // Next's internal request URL can use localhost behind a reverse proxy.
      // Host identifies the browser-facing authority; never trust an arbitrary
      // forwarding header or permit suffix/substring matches.
      sameOrigin = /^https?:$/.test(source.protocol) && source.origin === origin
        && source.host === (request.headers.get("host") || new URL(request.url).host);
    } catch { /* malformed origins are rejected */ }
    if (!sameOrigin) throw new RequestError("Origen de solicitud no permitido.", 403);
  }
}

export async function invoiceRouteError(error: unknown, route: string) {
  if (error instanceof ZodError) {
    return requestErrorResponse(new RequestError("Revisa los datos de la factura y confirma su revisión antes de descargar.", 400));
  }
  if (error instanceof RequestError && error.status < 500) return requestErrorResponse(error);
  const status = error instanceof RequestError && [502, 503, 504].includes(error.status)
    ? error.status as 502 | 503 | 504
    : error instanceof KitchenAuthConfigError || error instanceof DatabaseNotConfiguredError ? 503 : 500;
  await reportOperationalError({
    event: "invoices.request_failed", operation: route.endsWith("export") ? "invoices.export" : "invoices.extract",
    dependency: status === 502 || status === 504 ? "gemini" : "application", status, error, route,
  });
  return requestErrorResponse(new RequestError(error instanceof RequestError ? error.message
    : "No fue posible procesar la factura. Inténtalo nuevamente.", status));
}
