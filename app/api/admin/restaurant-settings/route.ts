import { ZodError } from "zod";
import { getKitchenSession, hasRole } from "@/lib/auth/kitchen-auth";
import { RequestError, requestErrorResponse } from "@/lib/http/request-error";
import { readBoundedJson } from "@/lib/http/bounded-json";
import { restaurantSettingsRepository } from "@/lib/restaurant/restaurant-settings-repository";
import { restaurantSettingsInputSchema } from "@/lib/restaurant/restaurant-settings-schema";
import { reportRouteFailure, routeFailureStatus } from "@/lib/observability/route-failure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

async function requireAdmin() {
  const session = await getKitchenSession();
  if (!session) throw new RequestError("Inicia sesión para configurar el restaurante.", 401);
  if (!hasRole(session, ["admin"])) throw new RequestError("Solo el administrador puede cambiar la configuración del restaurante.", 403);
  return session;
}

async function handleError(error: unknown, request: Request) {
  if (error instanceof RequestError) return requestErrorResponse(error);
  if (error instanceof ZodError) return requestErrorResponse(new RequestError("Escribe un número válido con + y código de país, por ejemplo +57 321 316 6885.", 400));
  await reportRouteFailure(error, "admin.restaurant-settings", "/api/admin/restaurant-settings", request);
  return Response.json({ error: "No fue posible consultar o guardar la configuración del restaurante." }, { status: routeFailureStatus(error), headers });
}

export async function GET(request: Request) {
  try {
    await requireAdmin();
    return Response.json({ settings: await restaurantSettingsRepository.get() }, { headers });
  } catch (error) { return handleError(error, request); }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAdmin();
    const origin = request.headers.get("origin");
    if (origin) {
      let allowed = false;
      try {
        const source = new URL(origin);
        allowed = /^https?:$/.test(source.protocol) && source.origin === origin
          && source.host === (request.headers.get("host") || new URL(request.url).host);
      } catch { /* Reject malformed origins. */ }
      if (!allowed) throw new RequestError("Origen de solicitud no permitido.", 403);
    }
    const settings = restaurantSettingsInputSchema.parse(await readBoundedJson(request, 4096));
    return Response.json({ settings: await restaurantSettingsRepository.update(settings, session.userId) }, { headers });
  } catch (error) { return handleError(error, request); }
}
