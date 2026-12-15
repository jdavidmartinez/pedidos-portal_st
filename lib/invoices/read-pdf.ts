import "server-only";
import { PDFDocument } from "pdf-lib";
import { RequestError } from "@/lib/http/request-error";
import { INVOICE_MAX_PAGES, INVOICE_PDF_MAX_BYTES } from "./invoice-schema";

// Raw PDF upload avoids multipart/base64 overhead against Vercel's body limit.
// Enforce actual streamed bytes too: Content-Length is not trusted.
export async function readInvoicePdf(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/pdf") {
    throw new RequestError("Selecciona un archivo PDF.", 415);
  }
  if (Number(request.headers.get("content-length")) > INVOICE_PDF_MAX_BYTES) {
    throw new RequestError("El PDF supera el máximo de 3 MB.", 413);
  }
  if (!request.body) throw new RequestError("El PDF está vacío.", 400);
  const reader = request.body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new RequestError("La carga del PDF tardó demasiado.", 408));
      void reader.cancel().catch(() => undefined);
    }, 15000);
  });
  try {
    const read = async () => {
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > INVOICE_PDF_MAX_BYTES) {
          void reader.cancel().catch(() => undefined);
          throw new RequestError("El PDF supera el máximo de 3 MB.", 413);
        }
        chunks.push(value);
      }
      return Buffer.concat(chunks, size);
    };
    const bytes = await Promise.race([read(), timeout]);
    clearTimeout(timer);
    if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-") {
      throw new RequestError("El archivo no es un PDF válido.", 400);
    }
    let pageCount: number;
    try {
      const document = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
      pageCount = document.getPageCount();
    } catch {
      throw new RequestError("No se pudo abrir el PDF. Verifica que no esté dañado ni protegido con contraseña.", 422);
    }
    if (pageCount < 1 || pageCount > INVOICE_MAX_PAGES) {
      throw new RequestError(`Carga una factura de entre 1 y ${INVOICE_MAX_PAGES} páginas.`, 422);
    }
    return { bytes, pageCount };
  } finally {
    clearTimeout(timer);
    reader.releaseLock();
  }
}
