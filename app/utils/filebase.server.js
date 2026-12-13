// Subida de PDF a Filebase (bucket IPFS, S3-compatible). Solo servidor.
import { S3Client, PutObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";

const MAX_BYTES = 5 * 1024 * 1024;
const BUCKET = process.env.FILEBASE_BUCKET;
const ACCESS = process.env.FILEBASE_ACCESS_KEY;
const SECRET = process.env.FILEBASE_SECRET_KEY;
const ENDPOINT = process.env.FILEBASE_ENDPOINT || "https://s3.filebase.com";
const REGION = process.env.FILEBASE_REGION || "us-east-1";
const GATEWAY = process.env.FILEBASE_GATEWAY || "https://ipfs.filebase.io";

let client;
function getClient() {
  if (!BUCKET || !ACCESS || !SECRET) {
    throw new Error("Faltan credenciales de Filebase (FILEBASE_BUCKET / FILEBASE_ACCESS_KEY / FILEBASE_SECRET_KEY).");
  }
  if (!client) {
    client = new S3Client({
      region: REGION,
      endpoint: ENDPOINT,
      forcePathStyle: true,
      credentials: { accessKeyId: ACCESS, secretAccessKey: SECRET },
    });
  }
  return client;
}

const safe = (s) =>
  String(s || "certificado")
    .normalize("NFKD")
    .replace(/[^\w.-]+/g, "-")
    .slice(0, 80);

function readCid(headers, metadata) {
  const fromHeaders = Object.entries(headers || {}).find(([k]) => k.toLowerCase() === "x-amz-meta-cid");
  if (fromHeaders) return fromHeaders[1];
  const fromMeta = Object.entries(metadata || {}).find(([k]) => k.toLowerCase() === "cid");
  return fromMeta ? fromMeta[1] : undefined;
}

export async function uploadPdfToFilebase(file, { nameHint } = {}) {
  if (!file || typeof file.arrayBuffer !== "function") throw new Error("Adjunta el certificado en PDF.");

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0) throw new Error("El PDF está vacío.");
  if (buffer.length > MAX_BYTES) throw new Error("El PDF supera el máximo de 5 MB.");
  if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new Error("El archivo no es un PDF válido.");

  const key = `certificados/${Date.now()}-${safe(nameHint)}-${Math.random().toString(36).slice(2, 8)}.pdf`;
  const s3 = getClient();

  const put = await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: buffer,
      ContentType: "application/pdf",
      Metadata: { name: String(nameHint || "certificado").slice(0, 120) },
    })
  );

  let cid = readCid(put.$metadata?.httpHeaders);
  if (!cid) {
    const head = await s3.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    cid = readCid(head.$metadata?.httpHeaders, head.Metadata);
  }
  if (!cid) throw new Error("Filebase no devolvió un CID (¿el bucket es de tipo IPFS?).");

  return { cid, url: `${GATEWAY}/ipfs/${cid}`, key };
}
