// Genera un PDF de certificado estandarizado a partir de los datos revisados.
import PDFDocument from "pdfkit";

const NAVY = "#0a1f44";
const NAVY2 = "#102a56";
const GOLD = "#ffc72c";
const GOLD_DEEP = "#d99a00";
const INK = "#0f172a";
const MUTED = "#5b6b86";
const LINE = "#e2e8f0";

const fmtDate = (unix) => {
  if (!unix) return "—";
  const d = new Date(Number(unix) * 1000);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("es-ES", { timeZone: "UTC", day: "2-digit", month: "long", year: "numeric" });
};

export function generateCertificatePdf({ recipientName, eventName, grade, issueDate, issuer }) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 0,
      info: { Title: `Certificado - ${recipientName || ""}`, Author: "CertiEmisor" },
    });
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const W = doc.page.width;
    const H = doc.page.height;
    const M = 56;
    const CW = W - 2 * M;

    // Fondo
    doc.rect(0, 0, W, H).fill("#f4f7fc");

    // Cabecera
    doc.rect(0, 0, W, 132).fill(NAVY);
    doc.rect(0, 126, W, 6).fill(GOLD);
    doc.fillColor(GOLD).font("Helvetica-Bold").fontSize(30).text("CertiEmisor", M, 42, { width: CW });
    doc
      .fillColor("#cfd9ee")
      .font("Helvetica")
      .fontSize(11)
      .text("Certificados académicos verificables en blockchain", M, 84, { width: CW, align: "right" });

    // Tarjeta
    const top = 172;
    doc.roundedRect(M, top, CW, H - top - 110, 18).fillAndStroke("#ffffff", LINE);

    // Título
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(38).text("CERTIFICADO", M, top + 46, { width: CW, align: "center" });
    doc.fillColor(MUTED).font("Helvetica").fontSize(13).text("de finalización", M, top + 96, { width: CW, align: "center" });

    // Destinatario
    doc.fillColor(MUTED).fontSize(12).text("Se otorga a", M, top + 148, { width: CW, align: "center" });
    doc
      .fillColor(NAVY)
      .font("Helvetica-Bold")
      .fontSize(26)
      .text(String(recipientName || "").toUpperCase(), M + 30, top + 172, { width: CW - 60, align: "center" });
    doc.moveTo(M + 130, top + 214).lineTo(W - M - 130, top + 214).lineWidth(2).strokeColor(GOLD).stroke();

    // Curso
    doc.fillColor(MUTED).font("Helvetica").fontSize(12).text("por haber completado", M, top + 238, { width: CW, align: "center" });
    doc
      .fillColor(NAVY2)
      .font("Helvetica-Bold")
      .fontSize(18)
      .text(String(eventName || ""), M + 40, top + 262, { width: CW - 80, align: "center" });

    // Nota y fecha
    doc
      .fillColor(INK)
      .font("Helvetica")
      .fontSize(13)
      .text(`Calificación: ${grade || "—"}`, M, top + 322, { width: CW, align: "center" });
    doc.text(`Fecha de emisión: ${fmtDate(issueDate)}`, M, top + 344, { width: CW, align: "center" });

    if (issuer) {
      doc
        .fillColor(MUTED)
        .fontSize(9)
        .text(`Emisor: ${issuer}`, M, top + 372, { width: CW, align: "center" });
    }

    // Sello
    doc.circle(W / 2, top + 430, 34).lineWidth(3).strokeColor(GOLD_DEEP).stroke();
    doc.fillColor(GOLD_DEEP).font("Helvetica-Bold").fontSize(10).text("VERIFICABLE", W / 2 - 45, top + 424, { width: 90, align: "center" });
    doc.fontSize(7).text("ON-CHAIN", W / 2 - 45, top + 438, { width: 90, align: "center" });

    // Pie
    doc
      .fillColor(MUTED)
      .font("Helvetica")
      .fontSize(9)
      .text(
        "Generado por CertiEmisor · Sonic Testnet. Verifica su autenticidad por ID/CID/hash en el portal público.",
        M,
        H - 70,
        { width: CW, align: "center" }
      );

    doc.end();
  });
}
