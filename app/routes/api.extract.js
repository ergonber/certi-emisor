import { json } from "@remix-run/node";
import { getClientIp } from "../utils/rateLimit.server";

const counts = globalThis.__extractCounts || (globalThis.__extractCounts = new Map());
const LIMIT = Number(process.env.EXTRACT_LIMIT) || 20;

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function action({ request }) {
  if (request.method !== "POST") return json({ error: "Método no permitido." }, { status: 405 });
  if (!sameOrigin(request)) return json({ error: "Origen no permitido." }, { status: 403 });

  const { isAiEnabled, extractFieldsFromText } = await import("../utils/groq.server");
  if (!isAiEnabled()) {
    return json({ error: "Extracción con IA no habilitada. Completa los campos manualmente." }, { status: 503 });
  }

  const ip = getClientIp(request);
  const used = (counts.get(ip) || 0) + 1;
  counts.set(ip, used);
  if (used > LIMIT) {
    return json({ error: "Límite de extracciones con IA alcanzado para esta IP." }, { status: 429 });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Envío inválido." }, { status: 400 });
  }

  const pdf = form.get("pdf");
  if (!pdf || typeof pdf === "string") return json({ error: "Adjunta un PDF." }, { status: 400 });

  try {
    const { extractPdfTextFromBuffer } = await import("../utils/pdfExtract.server");
    const { ocrPdfText, ocrEnabled } = await import("../utils/ocr.server");
    const buffer = Buffer.from(await pdf.arrayBuffer());
    let text = await extractPdfTextFromBuffer(buffer);
    if (!text || text.length < 20) {
      return json(
        { error: "No se pudo extraer texto (¿PDF escaneado?). Completa los campos manualmente." },
        { status: 422 }
      );
    }

    let fields = await extractFieldsFromText(text);

    // Segunda pasada: si faltan curso/nota y el PDF tenía texto "suficiente"
    // (es decir, no se aplicó OCR), probamos OCR y reintentamos. Cubre PDFs
    // con capa de texto parcial y contenido gráfico.
    const missing = !fields.eventName || !fields.grade;
    if (missing && ocrEnabled() && text.length >= 200) {
      try {
        const ocr = await ocrPdfText(buffer);
        if (ocr && ocr.length > 20) {
          const fields2 = await extractFieldsFromText(`${text} ${ocr}`.slice(0, 9000));
          fields = {
            recipientName: fields.recipientName || fields2.recipientName,
            eventName: fields.eventName || fields2.eventName,
            grade: fields.grade || fields2.grade,
            issueDate: fields.issueDate || fields2.issueDate,
          };
        }
      } catch (err) {
        console.warn("OCR segunda pasada falló:", err.message);
      }
    }

    return json({ ok: true, fields });
  } catch (err) {
    return json({ error: err.message || "No se pudo extraer la información." }, { status: 500 });
  }
}
