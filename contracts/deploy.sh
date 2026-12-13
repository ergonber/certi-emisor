#!/usr/bin/env bash
# Despliega CertificateRegistry en Sonic Testnet y actualiza la dirección en ambos repos.
set -euo pipefail
cd "$(dirname "$0")"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

: "${RPC_URL:=https://rpc.testnet.soniclabs.com}"
if [ -z "${PRIVATE_KEY:-}" ]; then
  echo "ERROR: define PRIVATE_KEY en contracts/.env (copia .env.example)." >&2
  exit 1
fi

echo "==> Compilando contrato..."
forge build

echo "==> Desplegando en $RPC_URL ..."
OUT=$(forge create src/CertificateRegistry.sol:CertificateRegistry \
  --rpc-url "$RPC_URL" \
  --private-key "$PRIVATE_KEY" \
  --broadcast \
  --json)

ADDRESS=$(printf '%s' "$OUT" | node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{const j=JSON.parse(d);process.stdout.write(j.deployedTo||"")})')

if [ -z "$ADDRESS" ]; then
  echo "ERROR: no se pudo obtener la dirección desplegada." >&2
  printf '%s\n' "$OUT" >&2
  exit 1
fi

echo "==> Contrato desplegado en: $ADDRESS"

OWNER=$(cast wallet address --private-key "$PRIVATE_KEY")
if [ -n "${DEMO_ISSUER_ADDRESS:-}" ] && [ "${DEMO_ISSUER_ADDRESS,,}" != "${OWNER,,}" ]; then
  echo "==> Autorizando emisor demo $DEMO_ISSUER_ADDRESS ..."
  cast send "$ADDRESS" "setIssuerAuthorization(address,bool)" "$DEMO_ISSUER_ADDRESS" true \
    --rpc-url "$RPC_URL" --private-key "$PRIVATE_KEY" >/dev/null
  echo "    Emisor demo autorizado."
fi

ROOT="$(cd .. && pwd)"
EMISOR_CONFIG="$ROOT/app/config.js"
VERIF_CONFIG="$ROOT/../verificador/lib/config.js"

node - "$ADDRESS" "$EMISOR_CONFIG" "$VERIF_CONFIG" <<'NODE'
const fs = require("fs");
const [address, ...files] = process.argv.slice(2);
for (const file of files) {
  if (!fs.existsSync(file)) { console.warn("No existe:", file); continue; }
  const src = fs.readFileSync(file, "utf8");
  const out = src.replace(
    /export const CONTRACT_ADDRESS = "0x[0-9a-fA-F]*";/,
    `export const CONTRACT_ADDRESS = "${address}";`
  );
  fs.writeFileSync(file, out);
  console.log("Actualizado:", file);
}
NODE

echo ""
echo "Listo. Dirección: $ADDRESS"
echo "Explorer: https://testnet.soniclabs.com/address/$ADDRESS"
echo "La wallet desplegadora queda como owner y emisor autorizado."
