import { json } from "@remix-run/node";
import { getClientIp, reserveTrial, releaseTrial } from "../utils/rateLimit.server";
import { CONTRACT_ADDRESS } from "../config";

const MAX_PDF_BYTES = 5 * 1024 * 1024;

const LIMITS = { recipientName: 120, eventName: 160, grade: 60 };
const str = (v) => String(v ?? "").trim();

const bad = (error, status = 400) => json({ error }, { status });

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true; // llamadas sin navegador (curl/server-to-server)
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

export async function action({ request }) {
  if (request.method !== "POST") return bad("Método no permitido.", 405);
  if (!sameOrigin(request)) return bad("Origen no permitido.", 403);

  let form;
  try {
    form = await request.formData();
  } catch {
    return bad("Envío inválido.");
  }

  const recipientName = str(form.get("recipientName"));
  const eventName = str(form.get("eventName"));
  const grade = str(form.get("grade"));
  const issueDateRaw = str(form.get("issueDate"));
  const pdf = form.get("pdf");
  const generatePdf = str(form.get("generatePdf")) === "true";

  if (!recipientName || !eventName || !grade) {
    return bad("Completa nombre del estudiante, curso y nota.");
  }
  if (recipientName.length > LIMITS.recipientName) return bad("El nombre es demasiado largo.");
  if (eventName.length > LIMITS.eventName) return bad("El curso es demasiado largo.");
  if (grade.length > LIMITS.grade) return bad("La nota es demasiado larga.");
  if (!generatePdf) {
    if (!pdf || typeof pdf === "string") return bad("Adjunta el PDF del certificado.");
    if (pdf.size > MAX_PDF_BYTES) return bad("El PDF supera el máximo de 5 MB.");
  }

  let issueDate = 0;
  if (issueDateRaw) {
    const ms = new Date(`${issueDateRaw}T00:00:00Z`).getTime();
    if (!Number.isNaN(ms)) issueDate = Math.floor(ms / 1000);
  }

  const ip = getClientIp(request);
  const reservation = await reserveTrial(ip);
  if (!reservation.allowed) {
    return json(
      { error: `Alcanzaste el límite de ${reservation.limit} certificados de prueba para esta IP.` },
      { status: 429 }
    );
  }

  try {
    const { uploadPdf } = await import("../utils/storage.server");
    const { issueCertificateOnChain } = await import("../utils/issuer.server");
    const { generateCertificatePdf } = await import("../utils/pdfGenerate.server");

    let toUpload = pdf;
    if (generatePdf) {
      const buffer = await generateCertificatePdf({
        recipientName,
        eventName,
        grade,
        issueDate,
        issuer: process.env.DEMO_ISSUER_ADDRESS,
      });
      toUpload = { name: "certificado.pdf", size: buffer.length, arrayBuffer: async () => buffer };
    }

    const upload = await uploadPdf(toUpload, { nameHint: `${recipientName} - ${eventName}` });
    const result = await issueCertificateOnChain({ recipientName, eventName, grade, issueDate, cid: upload.cid });

    return json({
      ok: true,
      ...result,
      cid: upload.cid,
      pdfUrl: upload.url,
      storage: upload.provider,
      recipientName,
      eventName,
      grade,
      issueDate,
      contract: process.env.CERTI_CONTRACT_ADDRESS || CONTRACT_ADDRESS,
      issuer: process.env.DEMO_ISSUER_ADDRESS || null,
      limit: reservation.limit,
      used: reservation.used,
      remaining: reservation.remaining,
    });
  } catch (err) {
    await releaseTrial(ip);
    return json({ error: err.message || "No se pudo emitir el certificado." }, { status: 500 });
  }
}
