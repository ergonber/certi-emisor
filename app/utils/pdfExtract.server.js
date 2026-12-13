// Extrae texto de un PDF (solo servidor). unpdf + fallback OCR si hay poco texto.
import { extractText } from "unpdf";
import { ocrPdfText, ocrEnabled } from "./ocr.server";

const MAX_BYTES = 10 * 1024 * 1024;
const OCR_THRESHOLD = 200; // chars: por debajo, asumimos PDF basado en imagen

export async function extractPdfTextFromBuffer(buffer, maxChars = 9000) {
  if (!buffer || !buffer.length) throw new Error("El PDF está vacío.");
  if (buffer.length > MAX_BYTES) throw new Error("El PDF es demasiado grande.");
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("El archivo no es un PDF válido.");

  let layer = "";
  try {
    const { text } = await extractText(new Uint8Array(buffer), { mergePages: true });
    layer = String(text || "");
  } catch {
    layer = "";
  }
  let out = layer.replace(/\s+/g, " ").trim();

  if (ocrEnabled() && out.length < OCR_THRESHOLD) {
    try {
      const ocr = await ocrPdfText(buffer);
      if (ocr && ocr.length > 20) out = `${out} ${ocr}`.trim();
    } catch (err) {
      console.warn("OCR fallback no disponible:", err.message);
    }
  }

  return out.slice(0, maxChars);
}

export async function extractPdfText(file, maxChars) {
  if (!file || typeof file.arrayBuffer !== "function") throw new Error("Adjunta un PDF.");
  return extractPdfTextFromBuffer(Buffer.from(await file.arrayBuffer()), maxChars);
}
