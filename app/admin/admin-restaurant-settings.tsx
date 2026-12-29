"use client";

import { useEffect, useState, type FormEvent } from "react";
import { formatRestaurantWhatsApp, restaurantSettingsInputSchema, restaurantSettingsSchema, restaurantWhatsAppUrl } from "@/lib/restaurant/restaurant-settings-schema";

export default function AdminRestaurantSettings() {
  const [number, setNumber] = useState("");
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const preview = restaurantSettingsInputSchema.safeParse({ whatsappNumber: number });

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/admin/restaurant-settings", { cache: "no-store", signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "No fue posible cargar la configuración.");
        const settings = restaurantSettingsSchema.parse(data.settings);
        if (!controller.signal.aborted) {
          setNumber(formatRestaurantWhatsApp(settings.whatsappNumber));
          setAvailable(true);
        }
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "No fue posible cargar la configuración.");
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || loading) return;
    setError(""); setNotice("");
    if (!preview.success) { setError("Escribe el número completo con + y código de país, por ejemplo +57 321 316 6885."); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/admin/restaurant-settings", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsappNumber: number }), signal: AbortSignal.timeout(15000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "No fue posible guardar el número.");
      const settings = restaurantSettingsSchema.parse(data.settings);
      setNumber(formatRestaurantWhatsApp(settings.whatsappNumber));
      setNotice("Número guardado. El menú usará este WhatsApp al volver a abrirse o recargarse.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible guardar el número.");
    } finally { setSaving(false); }
  }

  return <section id="restaurant-settings" aria-labelledby="restaurant-settings-title" className="mx-auto max-w-[1600px] px-4 pt-5">
    <div className="rounded-2xl border border-white/15 bg-[#171717] p-5">
      <h2 id="restaurant-settings-title" className="text-xl font-bold">Configuración del restaurante</h2>
      <p id="restaurant-whatsapp-help" className="mt-2 text-sm text-white/70">WhatsApp de contacto que aparece en el menú público. Incluye + y código de país; por ejemplo +57 321 316 6885.</p>
      {loading ? <p className="mt-4 text-sm text-white/70">Cargando configuración…</p> : <form onSubmit={save} className="mt-4 flex flex-wrap items-end gap-3">
        <label className="grid w-full gap-2 text-sm sm:w-80">WhatsApp del restaurante
          <input type="tel" autoComplete="tel" required maxLength={40} value={number} disabled={saving || !available} aria-describedby="restaurant-whatsapp-help"
            onChange={event => { setNumber(event.target.value); setNotice(""); setError(""); }} placeholder="+57 321 316 6885"
            className="rounded-lg border border-white/25 bg-black/30 px-3 py-3 text-white outline-none focus:border-yellow-300 disabled:opacity-50" />
        </label>
        <button type="submit" disabled={saving || !available || !preview.success} className="rounded-lg bg-[#facc15] px-4 py-3 text-sm font-bold text-black disabled:opacity-50">{saving ? "Guardando…" : "Guardar WhatsApp"}</button>
        {preview.success ? <a href={restaurantWhatsAppUrl(preview.data.whatsappNumber)} target="_blank" rel="noreferrer" className="rounded-lg border border-white/30 px-4 py-3 text-sm">Probar número ingresado</a> : null}
      </form>}
      {error ? <div className="mt-3"><p role="alert" className="text-sm text-red-200">{error}</p>
        {!available ? <button type="button" className="mt-2 text-sm text-yellow-200 underline" onClick={() => { setError(""); setLoading(true); setReload(value => value + 1); }}>Reintentar</button> : null}
      </div> : null}
      {notice ? <p role="status" className="mt-3 text-sm text-green-200">{notice}</p> : null}
    </div>
  </section>;
}
