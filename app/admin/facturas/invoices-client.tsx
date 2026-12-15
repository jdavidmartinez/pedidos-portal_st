"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { invoiceFilename } from "@/lib/invoices/invoice-filename";
import {
  INVOICE_MAX_ITEMS, INVOICE_PDF_MAX_BYTES, invoiceSchema, invoiceReviewWarnings,
  type Invoice, type InvoiceItem,
} from "@/lib/invoices/invoice-schema";

const inputClass = "w-full rounded-lg border border-white/25 bg-[#111] px-3 py-2 text-sm text-white focus:border-[#facc15] focus:outline-none focus:ring-1 focus:ring-[#facc15] disabled:opacity-50";
const buttonClass = "rounded-lg bg-[#facc15] px-4 py-3 text-sm font-bold text-black hover:bg-yellow-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-300 disabled:cursor-not-allowed disabled:opacity-50";
const summaryFields = [
  ["supplierName", "Proveedor", "text"], ["supplierTaxId", "NIT del proveedor", "text"],
  ["invoiceNumber", "Número de factura", "text"], ["issueDate", "Fecha de emisión", "date"],
  ["buyerName", "Comprador", "text"], ["buyerTaxId", "NIT del comprador", "text"],
  ["currency", "Moneda ISO (p. ej. COP)", "text"], ["subtotal", "Subtotal", "number"],
  ["tax", "Impuestos (importe)", "number"], ["discount", "Descuentos (importe)", "number"],
  ["total", "Total", "number"],
] as const;
const itemFields = [
  ["code", "Código", "text"], ["description", "Descripción", "text"],
  ["quantity", "Cantidad", "number"], ["unit", "Unidad", "text"],
  ["unitPrice", "Precio unitario", "number"], ["tax", "Impuesto importe", "number"], ["total", "Total renglón", "number"],
] as const;

const pesoNumberFormat = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 20 });

function LineTotalInput({ value, disabled, label, onChange }: {
  value: number | null;
  disabled: boolean;
  label: string;
  onChange: (value: number | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="relative min-w-36">
      <span aria-hidden="true" className="pointer-events-none absolute left-3 top-2 text-sm text-white/80">$</span>
      <input aria-label={label} aria-describedby="items-help" disabled={disabled}
        className={`${inputClass} pl-7 text-right tabular-nums`}
        type={editing ? "number" : "text"} inputMode="decimal" min={0} step="any"
        value={editing ? value ?? "" : value === null ? "" : pesoNumberFormat.format(value)}
        onFocus={() => setEditing(true)} onBlur={() => setEditing(false)}
        onChange={event => onChange(event.target.value === "" ? null : Number(event.target.value))} />
    </div>
  );
}

async function responseError(response: Response) {
  const data = await response.json().catch(() => null) as { error?: unknown } | null;
  if (response.status === 401) window.location.replace("/cocina/login?next=/admin/facturas");
  return typeof data?.error === "string" ? data.error : "No fue posible completar la operación. Inténtalo nuevamente.";
}

export default function InvoicesClient() {
  const [file, setFile] = useState<File | null>(null);
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [sourceName, setSourceName] = useState("");
  const [pageCount, setPageCount] = useState(0);
  const [busy, setBusy] = useState<"extract" | "export" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const warnings = invoice ? invoiceReviewWarnings(invoice) : [];

  function editInvoice(next: Invoice) {
    setInvoice(next);
    setReviewed(false);
    setNotice("");
  }

  async function extract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setNotice(""); setInvoice(null); setReviewed(false);
    if (!file) { setError("Selecciona una factura PDF."); return; }
    if (!file.name.toLowerCase().endsWith(".pdf") || !file.size || file.size > INVOICE_PDF_MAX_BYTES) {
      setError("Selecciona un PDF de hasta 3 MB que no esté vacío."); return;
    }
    setBusy("extract");
    try {
      const response = await fetch("/api/admin/invoices/extract", {
        method: "POST", headers: { "Content-Type": "application/pdf" }, body: file,
        signal: AbortSignal.timeout(75000),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const data = await response.json() as { invoice: unknown; pageCount: number };
      const parsed = invoiceSchema.parse(data.invoice);
      setInvoice(parsed); setSourceName(file.name); setPageCount(data.pageCount);
      setNotice("Lectura completada. Revisa los datos antes de descargar.");
    } catch (cause) {
      setError(cause instanceof Error && cause.name === "TimeoutError"
        ? "La lectura tardó demasiado. Intenta con un PDF más pequeño."
        : cause instanceof Error ? cause.message : "No fue posible leer la factura.");
    } finally { setBusy(null); }
  }

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!invoice || !reviewed) return;
    setError(""); setNotice("");
    const parsed = invoiceSchema.safeParse(invoice);
    if (!parsed.success) { setError("Revisa los campos: usa una fecha válida, moneda de tres letras y valores numéricos no negativos."); return; }
    setBusy("export");
    try {
      const response = await fetch("/api/admin/invoices/export", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoice: parsed.data, sourceName, reviewed }), signal: AbortSignal.timeout(30000),
      });
      if (!response.ok) throw new Error(await responseError(response));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = invoiceFilename();
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Excel generado. Revisa la descarga de tu navegador.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No fue posible generar el Excel.");
    } finally { setBusy(null); }
  }

  return (
    <main className="min-h-screen bg-[#111] px-4 py-8 text-white">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div><p className="text-xs font-bold uppercase tracking-widest text-[#facc15]">Administración</p><h1 className="mt-2 text-3xl font-black">Facturas a Excel</h1></div>
          <Link href="/admin" className="rounded-lg border border-white/30 px-4 py-2 hover:border-yellow-300">Volver a administración</Link>
        </header>
        <section aria-labelledby="upload-title" className="rounded-2xl border border-white/15 bg-[#191919] p-5">
          <h2 id="upload-title" className="text-xl font-bold">1. Carga una factura</h2>
          <p className="mt-2 text-sm text-white/75">PDF digital o escaneado, hasta 3 MB y 10 páginas. Una factura por archivo, con hasta 100 productos.</p>
          <p id="processing-notice" className="mt-2 text-sm text-white/75">Al pulsar «Extraer datos», el PDF se envía a Google Gemini para su lectura. Portal Pedidos no guarda el PDF ni los datos extraídos en su base de datos o almacenamiento. La lectura puede contener errores.</p>
          <form onSubmit={extract} className="mt-5 flex flex-wrap items-end gap-4">
            <label className="min-w-0 flex-1 text-sm font-medium">Factura PDF
              <input type="file" accept="application/pdf,.pdf" required disabled={busy !== null} aria-describedby="processing-notice" className={`${inputClass} mt-2 file:mr-3 file:rounded file:border-0 file:bg-white/15 file:px-3 file:py-1 file:text-white`}
                onChange={event => { setFile(event.target.files?.[0] || null); setInvoice(null); setReviewed(false); setError(""); setNotice(""); }} />
            </label>
            <button className={buttonClass} disabled={!file || busy !== null}>{busy === "extract" ? "Leyendo factura…" : "Extraer datos"}</button>
          </form>
        </section>
        {error ? <p role="alert" className="rounded-lg border border-red-300/40 bg-red-950/40 p-4 text-red-100">{error}</p> : null}
        <p role="status" aria-live="polite" className="text-sm text-yellow-200">{busy === "extract" ? "Procesando el PDF. Esto puede tardar hasta un minuto." : notice}</p>
        {invoice ? (
          <form onSubmit={download} className="space-y-6" aria-busy={busy === "export"}>
            <section className="rounded-2xl border border-white/15 bg-[#191919] p-5" aria-labelledby="review-title">
              <h2 id="review-title" className="text-xl font-bold">2. Revisa y corrige los datos</h2>
              <p className="mt-2 break-words text-sm text-white/75">{sourceName} · {pageCount} página(s). Contrasta los campos con el PDF original. Vacío significa no identificado; cero es un valor distinto.</p>
              <fieldset disabled={busy !== null} className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <legend className="sr-only">Datos generales de la factura</legend>
                {summaryFields.map(([key, label, type]) => (
                  <label key={key} className="text-sm text-white/85">{label}
                    <input className={`${inputClass} mt-1`} type={type} step={type === "number" ? "any" : undefined} min={type === "number" ? 0 : undefined}
                      maxLength={type === "text" ? (key === "currency" ? 3 : 500) : undefined}
                      value={invoice[key] ?? ""} onChange={event => editInvoice({ ...invoice, [key]: event.target.value === "" ? null : type === "number" ? Number(event.target.value) : key === "currency" ? event.target.value.toUpperCase() : event.target.value })} />
                  </label>
                ))}
              </fieldset>
            </section>
            <section className="rounded-2xl border border-white/15 bg-[#191919] p-5" aria-labelledby="items-title">
              <h3 id="items-title" className="text-lg font-bold">Detalle de productos</h3>
              <p id="items-help" className="mt-2 text-sm text-white/75">Transcribe los importes tal como aparecen. Los impuestos son valores, no porcentajes. En pantallas pequeñas, desplaza la tabla horizontalmente.</p>
              <div className="mt-4 overflow-x-auto" role="region" aria-labelledby="items-title" tabIndex={0}>
                <table className="w-full min-w-[1100px] text-left text-sm">
                  <thead><tr>{itemFields.map(([key, label]) => <th key={key} scope="col" className="px-2 pb-2">{label}</th>)}<th scope="col" className="px-2 pb-2">Acción</th></tr></thead>
                  <tbody>{invoice.items.map((item, index) => (
                    <tr key={index}>{itemFields.map(([key, label, type]) => (
                      <td key={key} className="p-1 align-top">
                        {key === "total" ? <LineTotalInput value={item.total} disabled={busy !== null} label={`${label}, producto ${index + 1}`}
                          onChange={value => editInvoice({ ...invoice, items: invoice.items.map((row, rowIndex) => rowIndex === index ? { ...row, total: value } : row) })} /> : <input aria-label={`${label}, producto ${index + 1}`} aria-describedby="items-help" disabled={busy !== null}
                          className={`${inputClass} ${key === "description" ? "min-w-64" : "min-w-28"}`} type={type} required={key === "description"}
                          maxLength={type === "text" ? key === "description" ? 1000 : 500 : undefined}
                          step={type === "number" ? "any" : undefined} min={type === "number" ? 0 : undefined} value={item[key] ?? ""}
                          onChange={event => {
                            const value = event.target.value === "" ? key === "description" ? "" : null : type === "number" ? Number(event.target.value) : event.target.value;
                            editInvoice({ ...invoice, items: invoice.items.map((row, rowIndex) => rowIndex === index ? { ...row, [key]: value } : row) });
                          }} />}
                      </td>
                    ))}<td className="p-1"><button type="button" disabled={busy !== null} aria-label={`Eliminar producto ${index + 1}`} className="rounded border border-red-300/40 p-2 text-red-200" onClick={() => editInvoice({ ...invoice, items: invoice.items.filter((_, rowIndex) => rowIndex !== index) })}>Eliminar</button></td></tr>
                  ))}</tbody>
                </table>
              </div>
              <button type="button" disabled={busy !== null || invoice.items.length >= INVOICE_MAX_ITEMS} className="mt-4 rounded-lg border border-white/30 px-4 py-2 text-sm disabled:opacity-50"
                onClick={() => {
                  const item: InvoiceItem = { code: null, description: "", quantity: null, unit: null, unitPrice: null, tax: null, total: null };
                  editInvoice({ ...invoice, items: [...invoice.items, item] });
                }}>Agregar producto</button>
            </section>
            {warnings.length ? <section aria-labelledby="warnings-title" className="rounded-2xl border border-yellow-300/40 p-5">
              <h3 id="warnings-title" className="font-bold text-yellow-200">Observaciones para revisar</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/85">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>
            </section> : null}
            <section className="space-y-4 rounded-2xl border border-white/15 bg-[#191919] p-5">
              <h2 className="text-xl font-bold">3. Descarga el Excel</h2>
              <p className="text-sm text-white/75">Incluye las hojas Factura, Productos y Revisión. Conserva los campos vacíos y los importes transcritos, sin recalcularlos.</p>
              <label className="flex items-start gap-3 text-sm"><input className="mt-1 h-4 w-4 accent-yellow-300" type="checkbox" required checked={reviewed} disabled={busy !== null} onChange={event => setReviewed(event.target.checked)} />He contrastado los datos con la factura y revisado las observaciones.</label>
              <button className={buttonClass} disabled={!reviewed || busy !== null}>{busy === "export" ? "Generando Excel…" : "Descargar Excel"}</button>
            </section>
          </form>
        ) : null}
      </div>
    </main>
  );
}
