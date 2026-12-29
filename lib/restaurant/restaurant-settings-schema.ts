import { z } from "zod";

const internationalDigits = z.string().regex(/^[1-9][0-9]{7,14}$/);

export const restaurantSettingsSchema = z.object({
  whatsappNumber: internationalDigits,
});

export const restaurantSettingsInputSchema = z.object({
  whatsappNumber: z.string().trim().max(40)
    .regex(/^\+[1-9][0-9 ()-]*$/, "Escribe el número con + y código de país, por ejemplo +57 321 316 6885.")
    .transform(value => value.slice(1).replace(/[ ()-]/g, ""))
    .pipe(internationalDigits),
});

export type RestaurantSettings = z.infer<typeof restaurantSettingsSchema>;

export function restaurantWhatsAppUrl(number: string) {
  const digits = internationalDigits.parse(number);
  return `https://wa.me/${digits}?text=${encodeURIComponent("Hola, quiero comunicarme con el restaurante.")}`;
}

export function formatRestaurantWhatsApp(number: string) {
  const digits = internationalDigits.parse(number);
  return /^57[0-9]{10}$/.test(digits)
    ? `+57 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`
    : `+${digits}`;
}
