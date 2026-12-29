import { restaurantSettingsRepository } from "@/lib/restaurant/restaurant-settings-repository";
import { reportRouteFailure, routeFailureStatus } from "@/lib/observability/route-failure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    // Expose only the business contact field, not audit metadata or user IDs.
    return Response.json({ settings: await restaurantSettingsRepository.get() }, { headers });
  } catch (error) {
    await reportRouteFailure(error, "restaurant-settings.read", "/api/restaurant-settings", request);
    return Response.json({ error: "El contacto del restaurante no está disponible temporalmente." }, { status: routeFailureStatus(error), headers });
  }
}
