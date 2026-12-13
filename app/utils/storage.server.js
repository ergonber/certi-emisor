// Despachador de almacenamiento del PDF. Proveedor conmutable por STORAGE_PROVIDER.
import { uploadPdfToPinata } from "./pinata.server";
import { uploadPdfToFilebase } from "./filebase.server";

export const MAX_PDF_BYTES = 5 * 1024 * 1024;

function providerName() {
  const explicit = (process.env.STORAGE_PROVIDER || "").toLowerCase().trim();
  if (explicit) return explicit;
  if (process.env.FILEBASE_ACCESS_KEY) return "filebase";
  return "pinata";
}

/**
 * @returns {Promise<{cid: string, url: string, provider: string}>}
 */
export async function uploadPdf(file, opts = {}) {
  const provider = providerName();

  if (provider === "filebase") {
    const res = await uploadPdfToFilebase(file, opts);
    return { ...res, provider: "filebase" };
  }

  if (provider === "pinata") {
    const cid = await uploadPdfToPinata(file, opts);
    const gateway = process.env.PINATA_GATEWAY || "https://gateway.pinata.cloud";
    return { cid, url: `${gateway}/ipfs/${cid}`, provider: "pinata" };
  }

  throw new Error(`STORAGE_PROVIDER desconocido: ${provider}`);
}
