import { json } from "@remix-run/node";
import { getClientIp, getTrialStatus } from "../utils/rateLimit.server";
import { CONTRACT_ADDRESS } from "../config";

export async function loader({ request }) {
  const ip = getClientIp(request);
  const status = await getTrialStatus(ip);

  let total = null;
  try {
    const { getTotalOnChain } = await import("../utils/issuer.server");
    total = await getTotalOnChain();
  } catch {
    total = null;
  }

  return json(
    {
      ...status,
      total,
      contract: process.env.CERTI_CONTRACT_ADDRESS || CONTRACT_ADDRESS,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
