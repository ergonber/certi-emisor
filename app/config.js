// Configuración compartida de la red y del contrato.
// IMPORTANTE: tras desplegar CertificateRegistry, reemplaza esta dirección.
export const CONTRACT_ADDRESS = "0xc52F2e4386bC3E7aF7FD60B7C77c64B71c8E7A32";

// Wallet del emisor/admin (pública). La clave privada vive solo en el servidor (env).
export const DEMO_ISSUER_ADDRESS = "0x520C105f98873A7d622ef620954d2f284222774B";

// Portal público de verificación (repo hermano `verificador`).
export const VERIFIER_URL = "https://verificador-xi.vercel.app";

// Certificados de prueba gratuitos por IP.
export const TRIAL_LIMIT = 2;

export const CONFIG = {
  CHAIN_ID: 14601,
  CHAIN_ID_HEX: "0x3909",
  CHAIN_NAME: "Sonic Testnet",
  NATIVE_CURRENCY: {
    name: "Sonic",
    symbol: "S",
    decimals: 18,
  },
  RPC_URL: "https://rpc.testnet.soniclabs.com",
  EXPLORER_URL: "https://testnet.soniclabs.com",
};

export const isConfigured = () =>
  CONTRACT_ADDRESS && CONTRACT_ADDRESS !== "0x0000000000000000000000000000000000000000";

export const explorerTx = (hash) => `${CONFIG.EXPLORER_URL}/tx/${hash}`;
export const explorerAddress = (address) => `${CONFIG.EXPLORER_URL}/address/${address}`;

/** Fecha "YYYY-MM-DD" -> segundos UNIX (UTC). */
export const dateToUnix = (value) => {
  if (!value) return 0;
  const ms = new Date(`${value}T00:00:00Z`).getTime();
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
};

/** segundos UNIX (o ms) -> "DD/MM/YYYY". */
export const unixToDate = (value) => {
  if (!value) return "";
  let n = Number(value);
  if (n > 1e12) n = Math.floor(n / 1000); // por si viniera en ms
  return new Date(n * 1000).toLocaleDateString("es-ES", { timeZone: "UTC" });
};
