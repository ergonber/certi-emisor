// Subida de PDF a Pinata (IPFS). Solo servidor: usa PINATA_JWT.
const PINATA_JWT = process.env.PINATA_JWT;
const PINATA_GATEWAY = process.env.PINATA_GATEWAY || "https://gateway.pinata.cloud";
const MAX_BYTES = 5 * 1024 * 1024;

export const MAX_PDF_BYTES = MAX_BYTES;
export const pinataGatewayUrl = (cid) => `${PINATA_GATEWAY}/ipfs/${cid}`;

export async function uploadPdfToPinata(file, { nameHint } = {}) {
  if (!PINATA_JWT) throw new Error("Falta configurar PINATA_JWT en el servidor.");
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Adjunta el certificado en PDF.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0) throw new Error("El PDF está vacío.");
  if (buffer.length > MAX_BYTES) throw new Error("El PDF supera el máximo de 5 MB.");

  const magic = buffer.subarray(0, 5).toString("latin1");
  if (magic !== "%PDF-") throw new Error("El archivo no es un PDF válido.");

  const form = new FormData();
  const blob = new Blob([buffer], { type: "application/pdf" });
  form.append("file", blob, file.name || "certificado.pdf");
  form.append(
    "pinataMetadata",
    JSON.stringify({ name: (nameHint || file.name || "certificado").slice(0, 120) })
  );

  const res = await fetch("https://api.pinata.cloud/pinning/pinFileToIPFS", {
    method: "POST",
    headers: { Authorization: `Bearer ${PINATA_JWT}` },
    body: form,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Pinata respondió ${res.status}: ${text.slice(0, 180)}`);
  }

  const data = await res.json();
  if (!data.IpfsHash) throw new Error("Pinata no devolvió un CID.");
  return data.IpfsHash;
}
