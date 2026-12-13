import { json } from "@remix-run/node";
import { getClientIp } from "../utils/rateLimit.server";

const counts = globalThis.__parseCounts || (globalThis.__parseCounts = new Map());
const LIMIT = Number(process.env.EXTRACT_LIMIT) || 20;

const bad = (error, status = 400) => json({ error }, { status });

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/** Interpreta un texto (p.ej. salida de OCR en el navegador) y devuelve los campos. */
export async function action({ request }) {
  if (request.method !== "POST") return bad("Método no permitido.", 405);
  if (!sameOrigin(request)) return bad("Origen no permitido.", 403);

  const ip = getClientIp(request);
  const used = (counts.get(ip) || 0) + 1;
  counts.set(ip, used);
  if (used > LIMIT) return bad("Límite de extracciones con IA alcanzado para esta IP.", 429);

  let form;
  try {
    form = await request.formData();
  } catch {
    return bad("Envío inválido.");
  }

  let text = String(form.get("text") || "").replace(/\s+/g, " ").trim();
  if (text.length < 20) return bad("Texto insuficiente.");
  if (text.length > 12000) text = text.slice(0, 12000);

  const { isAiEnabled, extractFieldsFromText } = await import("../utils/groq.server");
  if (!isAiEnabled()) return bad("Extracción con IA no habilitada.", 503);

  try {
    const fields = await extractFieldsFromText(text);
    return json({ ok: true, fields });
  } catch (err) {
    return bad(err.message || "No se pudo interpretar el texto.", 500);
  }
}
