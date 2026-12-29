import { afterEach, expect, it, vi } from "vitest";
import { GET as publicSettings } from "@/app/api/restaurant-settings/route";
import { GET, PATCH } from "@/app/api/admin/restaurant-settings/route";
import * as auth from "@/lib/auth/kitchen-auth";
import { restaurantSettingsRepository } from "@/lib/restaurant/restaurant-settings-repository";
import { formatRestaurantWhatsApp, restaurantSettingsInputSchema, restaurantWhatsAppUrl } from "@/lib/restaurant/restaurant-settings-schema";

afterEach(() => vi.restoreAllMocks());
const session = { userId: "test-admin", username: "administrador", role: "admin" as const, expiresAt: Date.now() + 60000 };
const request = (value: unknown) => new Request("http://localhost/api/admin/restaurant-settings", {
  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
});

it("normalizes international input and builds the matching WhatsApp label and link", () => {
  const parsed = restaurantSettingsInputSchema.parse({ whatsappNumber: " +57 (300) 123-4567 " });
  expect(parsed.whatsappNumber).toBe("573001234567");
  expect(formatRestaurantWhatsApp(parsed.whatsappNumber)).toBe("+57 300 123 4567");
  expect(restaurantWhatsAppUrl(parsed.whatsappNumber)).toBe(`https://wa.me/573001234567?text=${encodeURIComponent("Hola, quiero comunicarme con el restaurante.")}`);
});

it.each(["3213166885", "https://wa.me/573001234567", "+00 12345678", "+123", "+1234567890123456", "+57 abc", "javascript:alert(1)"])("rejects ambiguous or unsafe phone input %s", whatsappNumber => {
  expect(restaurantSettingsInputSchema.safeParse({ whatsappNumber }).success).toBe(false);
});

it.each([null, { ...session, role: "kitchen" as const }])("protects reads and writes before accessing settings for %j", async user => {
  vi.spyOn(auth, "getKitchenSession").mockResolvedValue(user);
  const get = vi.spyOn(restaurantSettingsRepository, "get");
  const update = vi.spyOn(restaurantSettingsRepository, "update");
  for (const handler of [GET, PATCH]) {
    const response = await handler(request({ whatsappNumber: "+57 300 123 4567" }));
    expect(response.status).toBe(user ? 403 : 401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  }
  expect(get).not.toHaveBeenCalled(); expect(update).not.toHaveBeenCalled();
});

it("saves normalized numbers under the authenticated administrator", async () => {
  vi.spyOn(auth, "getKitchenSession").mockResolvedValue(session);
  const update = vi.spyOn(restaurantSettingsRepository, "update").mockResolvedValue({ whatsappNumber: "573001234567" });
  const response = await PATCH(request({ whatsappNumber: "+57 (300) 123-4567" }));
  expect(response.status).toBe(200);
  expect(update).toHaveBeenCalledWith({ whatsappNumber: "573001234567" }, session.userId);
  expect(await response.json()).toEqual({ settings: { whatsappNumber: "573001234567" } });
});

it("rejects invalid and oversized requests without writing anything", async () => {
  vi.spyOn(auth, "getKitchenSession").mockResolvedValue(session);
  const update = vi.spyOn(restaurantSettingsRepository, "update");
  expect((await PATCH(request({ whatsappNumber: "3213166885" }))).status).toBe(400);
  expect((await PATCH(request({ whatsappNumber: "x".repeat(5000) }))).status).toBe(413);
  expect(update).not.toHaveBeenCalled();
});

it("rejects foreign browser origins and accepts the exact browser-facing Host", async () => {
  vi.spyOn(auth, "getKitchenSession").mockResolvedValue(session);
  const update = vi.spyOn(restaurantSettingsRepository, "update").mockResolvedValue({ whatsappNumber: "573001234567" });
  const foreign = request({ whatsappNumber: "+573001234567" }); foreign.headers.set("origin", "https://other.test");
  expect((await PATCH(foreign)).status).toBe(403);
  expect(update).not.toHaveBeenCalled();
  const same = request({ whatsappNumber: "+573001234567" });
  same.headers.set("host", "127.0.0.1:3000"); same.headers.set("origin", "http://127.0.0.1:3000");
  expect((await PATCH(same)).status).toBe(200);
});

it("publishes only the saved contact without caching or requiring a session", async () => {
  vi.spyOn(restaurantSettingsRepository, "get").mockResolvedValue({ whatsappNumber: "573009998877" });
  const response = await publicSettings(new Request("http://test/api/restaurant-settings"));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ settings: { whatsappNumber: "573009998877" } });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
});

it("hides storage failure details from the public endpoint", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.spyOn(restaurantSettingsRepository, "get").mockRejectedValue(new Error("private-database-sentinel"));
  const response = await publicSettings(new Request("http://test/api/restaurant-settings"));
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain("private-database-sentinel");
});
