import { json } from "@remix-run/node";

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const bad = (error, status = 400) => json({ error }, { status });
const str = (v) => String(v ?? "").trim();
const dateToUnix = (v) => {
  if (!v) return 0;
  const ms = new Date(`${v}T00:00:00Z`).getTime();
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
};

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

/**
 * Modo institución: sube el PDF a IPFS solo si la petición viene firmada por una
 * wallet autorizada en el contrato. Evita abusar del Pinata del proyecto.
 */
export async function action({ request }) {
  if (request.method !== "POST") return bad("Método no permitido.", 405);
  if (!sameOrigin(request)) return bad("Origen no permitido.", 403);

  let form;
  try {
    form = await request.formData();
  } catch {
    return bad("Envío inválido.");
  }

  const pdf = form.get("pdf");
  const generatePdf = str(form.get("generatePdf")) === "true";
  const recipientName = str(form.get("recipientName"));
  const eventName = str(form.get("eventName"));
  const grade = str(form.get("grade"));
  const issueDate = dateToUnix(str(form.get("issueDate")));
  const issuerAddress = String(form.get("issuerAddress") || "").trim();
  const message = String(form.get("message") || "");
  const signature = String(form.get("signature") || "");

  if (!generatePdf) {
    if (!pdf || typeof pdf === "string") return bad("Adjunta el PDF del certificado.");
    if (pdf.size > MAX_PDF_BYTES) return bad("El PDF supera el máximo de 5 MB.");
  } else if (!recipientName || !eventName || !grade) {
    return bad("Faltan datos para generar el certificado.");
  }

  const { default: Web3 } = await import("web3");
  const web3 = new Web3();
  if (!web3.utils.isAddress(issuerAddress)) return bad("Dirección de emisor inválida.");
  if (!signature || !message) return bad("Falta la firma de autorización.");

  // multipart normaliza \n a \r\n; normalizamos para que la firma coincida.
  const messageToVerify = message.replace(/\r\n/g, "\n");

  const tsMatch = messageToVerify.match(/ts:(\d{10,13})/);
  const ts = tsMatch ? Number(tsMatch[1]) : 0;
  if (!ts || Math.abs(Date.now() - ts) > 5 * 60 * 1000) {
    return bad("La firma expiró. Vuelve a intentarlo.", 401);
  }

  let recovered;
  try {
    recovered = web3.utils.toChecksumAddress(web3.eth.accounts.recover(messageToVerify, signature));
  } catch {
    return bad("Firma no válida.", 401);
  }
  if (recovered !== web3.utils.toChecksumAddress(issuerAddress)) {
    return bad("La firma no corresponde a la wallet indicada.", 401);
  }

  let authorized = false;
  try {
    const { isAuthorizedIssuer } = await import("../utils/issuer.server");
    authorized = await isAuthorizedIssuer(issuerAddress);
  } catch {
    return bad("No se pudo comprobar la autorización en el contrato.", 500);
  }
  if (!authorized) return bad("Esta wallet no está autorizada para emitir certificados.", 403);

  try {
    const { uploadPdf } = await import("../utils/storage.server");
    const { generateCertificatePdf } = await import("../utils/pdfGenerate.server");

    let toUpload = pdf;
    if (generatePdf) {
      const buffer = await generateCertificatePdf({
        recipientName,
        eventName,
        grade,
        issueDate,
        issuer: issuerAddress,
      });
      toUpload = { name: "certificado.pdf", size: buffer.length, arrayBuffer: async () => buffer };
    }

    const upload = await uploadPdf(toUpload, { nameHint: `institucion-${issuerAddress}` });
    return json({ ok: true, cid: upload.cid, pdfUrl: upload.url, storage: upload.provider });
  } catch (err) {
    return bad(err.message || "No se pudo subir el PDF.", 500);
  }
}
