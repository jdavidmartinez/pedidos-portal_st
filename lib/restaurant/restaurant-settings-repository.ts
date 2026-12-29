import "server-only";
import { getSql } from "@/lib/db/neon";
import { restaurantSettingsSchema, type RestaurantSettings } from "./restaurant-settings-schema";

function settingsFromRow(row: Record<string, unknown> | undefined): RestaurantSettings {
  return restaurantSettingsSchema.parse({ whatsappNumber: row?.whatsapp_number });
}

export const restaurantSettingsRepository = {
  async get(): Promise<RestaurantSettings> {
    const rows = await getSql().query(
      "SELECT whatsapp_number FROM restaurant_settings WHERE id = 1",
      [], { arrayMode: false, fullResults: false, fetchOptions: { signal: AbortSignal.timeout(5000) } },
    );
    return settingsFromRow(rows[0]);
  },
  async update(settings: RestaurantSettings, userId: string): Promise<RestaurantSettings> {
    const input = restaurantSettingsSchema.parse(settings);
    const rows = await getSql().query(`
      INSERT INTO restaurant_settings (id, whatsapp_number, updated_by)
      VALUES (1, $1, $2)
      ON CONFLICT (id) DO UPDATE SET
        whatsapp_number = EXCLUDED.whatsapp_number,
        updated_at = now(), updated_by = EXCLUDED.updated_by
      RETURNING whatsapp_number
    `, [input.whatsappNumber, userId], { arrayMode: false, fullResults: false, fetchOptions: { signal: AbortSignal.timeout(5000) } });
    return settingsFromRow(rows[0]);
  },
};
