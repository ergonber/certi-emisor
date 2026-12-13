import { json } from "@remix-run/node";
import { CONTRACT_ADDRESS, CONFIG } from "../config";

const has = (k) => Boolean(process.env[k]);

/** Diagnóstico seguro: indica qué variables están presentes (sin exponer valores). */
export async function loader() {
  return json(
    {
      ok: true,
      node: process.version,
      contract: process.env.CERTI_CONTRACT_ADDRESS || CONTRACT_ADDRESS,
      chainId: CONFIG.CHAIN_ID,
      env: {
        CERTI_CONTRACT_ADDRESS: has("CERTI_CONTRACT_ADDRESS"),
        SONIC_RPC_URL: has("SONIC_RPC_URL"),
        DEMO_ISSUER_ADDRESS: has("DEMO_ISSUER_ADDRESS"),
        DEMO_ISSUER_PRIVATE_KEY: has("DEMO_ISSUER_PRIVATE_KEY"),
        STORAGE_PROVIDER: process.env.STORAGE_PROVIDER || null,
        FILEBASE_BUCKET: has("FILEBASE_BUCKET"),
        FILEBASE_ACCESS_KEY: has("FILEBASE_ACCESS_KEY"),
        FILEBASE_SECRET_KEY: has("FILEBASE_SECRET_KEY"),
        PINATA_JWT: has("PINATA_JWT"),
        GROQ_API_KEY: has("GROQ_API_KEY"),
        AI_EXTRACT_ENABLED: process.env.AI_EXTRACT_ENABLED || null,
        GROQ_MODEL: process.env.GROQ_MODEL || null,
        OCR_ENABLED: process.env.OCR_ENABLED || null,
        TRIAL_LIMIT: process.env.TRIAL_LIMIT || null,
        KV_REST_API_URL: has("KV_REST_API_URL") || has("UPSTASH_REDIS_REST_URL"),
        KV_REST_API_TOKEN: has("KV_REST_API_TOKEN") || has("UPSTASH_REDIS_REST_TOKEN"),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
