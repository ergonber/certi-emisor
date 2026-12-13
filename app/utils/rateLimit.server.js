// Rate limit del trial por IP. Producción: Vercel KV / Upstash (REST).
// Fallback: memoria del proceso (solo dev / demo).
import { TRIAL_LIMIT } from "../config";

const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const useKV = Boolean(KV_URL && KV_TOKEN);

const memoryStore = globalThis.__trialStore || (globalThis.__trialStore = new Map());

export const LIMIT = Number(process.env.TRIAL_LIMIT) || TRIAL_LIMIT;

// Cambiar TRIAL_NAMESPACE en Vercel reinicia los contadores por IP (nuevas claves).
const NAMESPACE = process.env.TRIAL_NAMESPACE || "v1";

/** IP del cliente. En Vercel viene en x-forwarded-for (no spoofeable por el cliente). */
export function getClientIp(request) {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return request.headers.get("x-real-ip") || request.headers.get("cf-connecting-ip") || "unknown";
}

const keyFor = (ip) => `${NAMESPACE}:trial:${ip}`;

async function kv(path, method = "GET") {
  const res = await fetch(`${KV_URL}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${KV_TOKEN}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`KV ${res.status}`);
  return res.json();
}

async function readUsed(ip) {
  if (useKV) {
    try {
      const data = await kv(`get/${encodeURIComponent(keyFor(ip))}`);
      return Number(data.result || 0);
    } catch (err) {
      console.warn("KV get falló, usando memoria:", err.message);
    }
  }
  return memoryStore.get(keyFor(ip)) || 0;
}

export async function getTrialStatus(ip) {
  const used = await readUsed(ip);
  return { limit: LIMIT, used, remaining: Math.max(0, LIMIT - used) };
}

/**
 * Reserva atómica de un cupo antes de emitir. Si supera el límite se libera.
 * Debe llamarse a releaseTrial(ip) si la emisión posterior falla.
 */
export async function reserveTrial(ip) {
  const key = keyFor(ip);

  if (useKV) {
    try {
      const inc = await kv(`incr/${encodeURIComponent(key)}`, "POST");
      const used = Number(inc.result);
      if (used > LIMIT) {
        await kv(`decr/${encodeURIComponent(key)}`, "POST");
        return { allowed: false, limit: LIMIT, used: LIMIT, remaining: 0 };
      }
      return { allowed: true, limit: LIMIT, used, remaining: Math.max(0, LIMIT - used) };
    } catch (err) {
      console.warn("KV incr falló, usando memoria:", err.message);
    }
  }

  const used = (memoryStore.get(key) || 0) + 1;
  memoryStore.set(key, used);
  if (used > LIMIT) {
    memoryStore.set(key, used - 1);
    return { allowed: false, limit: LIMIT, used: LIMIT, remaining: 0 };
  }
  return { allowed: true, limit: LIMIT, used, remaining: Math.max(0, LIMIT - used) };
}

export async function releaseTrial(ip) {
  const key = keyFor(ip);
  if (useKV) {
    try {
      await kv(`decr/${encodeURIComponent(key)}`, "POST");
      return;
    } catch (err) {
      console.warn("KV decr falló, usando memoria:", err.message);
    }
  }
  const used = Math.max(0, (memoryStore.get(key) || 0) - 1);
  memoryStore.set(key, used);
}
