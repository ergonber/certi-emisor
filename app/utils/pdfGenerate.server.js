// Genera un PDF de certificado estandarizado con pdf-lib (puro JS, compatible Vercel).
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const NAVY = rgb(0.039, 0.122, 0.267);
const GOLD = rgb(1, 0.78, 0.173);
const GOLD_DEEP = rgb(0.851, 0.604, 0);
const MUTED = rgb(0.357, 0.42, 0.525);
const LINE = rgb(0.886, 0.91, 0.941);
const BG = rgb(0.957, 0.969, 0.988);
const WHITE = rgb(1, 1, 1);
const LIGHT = rgb(0.812, 0.851, 0.933);

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const fmtDate = (unix) => {
  if (!unix) return "-";
  const d = new Date(Number(unix) * 1000);
  if (Number.isNaN(d.getTime())) return "-";
  return `${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
};

// WinAnsi (StandardFonts) cubre Latin-1; limpiamos lo que no se puede codificar.
const clean = (s) =>
  String(s ?? "")
    .replace(/[\u2010-\u2015]/g, "-")
    .replace(/[^\x00-\xFF]/g, "")
    .trim();

export async function generateCertificatePdf({ recipientName, eventName, grade, issueDate, issuer }) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595.28, 841.89]); // A4
  const { width: W, height: H } = page.getSize();

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);

  // Fondo y cabecera
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: BG });
  page.drawRectangle({ x: 0, y: H - 100, width: W, height: 100, color: NAVY });
  page.drawRectangle({ x: 0, y: H - 106, width: W, height: 6, color: GOLD });

  page.drawText(clean("CertiEmisor"), { x: 56, y: H - 62, size: 28, font: bold, color: GOLD });
  const sub = clean("Certificados academicos verificables en blockchain");
  page.drawText(sub, {
    x: W - 56 - regular.widthOfTextAtSize(sub, 11),
    y: H - 82,
    size: 11,
    font: regular,
    color: LIGHT,
  });

  // Tarjeta
  const cardX = 48;
  const cardY = 120;
  const cardW = W - 96;
  const cardH = H - 260;
  page.drawRectangle({ x: cardX, y: cardY, width: cardW, height: cardH, color: WHITE, borderColor: LINE, borderWidth: 1.5 });

  const maxTextW = cardW - 80;
  const drawCentered = (text, font, size, color, y, customMax = maxTextW) => {
    let t = clean(text);
    let s = size;
    while (s > 8 && font.widthOfTextAtSize(t, s) > customMax) s -= 1;
    if (font.widthOfTextAtSize(t, s) > customMax) {
      while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, s) > customMax) t = t.slice(0, -1);
      t = `${t}...`;
    }
    const w = font.widthOfTextAtSize(t, s);
    page.drawText(t, { x: (W - w) / 2, y, size: s, font, color });
  };

  drawCentered("CERTIFICADO", bold, 36, NAVY, H - 200);
  drawCentered("de finalizacion", regular, 13, MUTED, H - 228);
  drawCentered("Se otorga a", regular, 12, MUTED, H - 272);
  drawCentered(String(recipientName || "").toUpperCase(), bold, 26, NAVY, H - 312);

  page.drawLine({ start: { x: W / 2 - 150, y: H - 338 }, end: { x: W / 2 + 150, y: H - 338 }, thickness: 2, color: GOLD });

  drawCentered("por haber completado", regular, 12, MUTED, H - 372);
  drawCentered(eventName || "", bold, 18, NAVY, H - 402);
  drawCentered(`Calificacion: ${grade || "-"}`, regular, 13, rgb(0.059, 0.09, 0.165), H - 452);
  drawCentered(`Fecha de emision: ${fmtDate(issueDate)}`, regular, 13, rgb(0.059, 0.09, 0.165), H - 475);
  if (issuer) drawCentered(`Emisor: ${issuer}`, regular, 9, MUTED, H - 500);

  // Sello
  const sealY = H - 568;
  page.drawEllipse({ x: W / 2, y: sealY, xScale: 34, yScale: 34, borderColor: GOLD_DEEP, borderWidth: 3 });
  drawCentered("VERIFICABLE", bold, 9, GOLD_DEEP, sealY + 3, 80);
  drawCentered("ON-CHAIN", regular, 7, GOLD_DEEP, sealY - 9, 80);

  // Pie
  drawCentered(
    "Generado por CertiEmisor - Sonic Testnet. Verifica su autenticidad por ID/CID/hash en el portal publico.",
    regular,
    9,
    MUTED,
    60
  );

  const bytes = await pdf.save();
  return Buffer.from(bytes);
}
