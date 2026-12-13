# CertiEmisor — Emisión de certificados en blockchain

App web + contrato inteligente para **emitir certificados académicos verificables** en
**Sonic Testnet**. El PDF se ancla en **IPFS (Filebase por defecto; Pinata opcional)** y sus 5 datos
se registran on-chain. El verificador público (repo hermano `verificador`) consulta el contrato.

## Esquema del certificado (5 campos)

| Campo | Tipo | Descripción |
|---|---|---|
| `recipientName` | string | Nombre del estudiante |
| `eventName` | string | Curso o evento |
| `grade` | string | Nota / calificación |
| `issueDate` | uint256 | Fecha de emisión (segundos UNIX) |
| `cid` | string | CID del PDF en IPFS |

Metadata: `issuer` (emisor), `active` (revocable), `certificateId` (secuencial).

## Dos modos de emisión

### Demo (2 gratis por IP)
1. El visitante sube el PDF y los datos (sin wallet ni gas).
2. El servidor sube el PDF a **IPFS (Filebase)** y firma la emisión con una **wallet emisora demo**
   (`DEMO_ISSUER_PRIVATE_KEY`), que paga el gas.
3. Límite de **2 certificados por IP** (Vercel KV/Upstash; fallback a memoria en local).

> El límite se impone en el servidor: la clave que firma es privada del backend, así que no se
> puede saltar desde el navegador.

### Institución (MetaMask)
1. El emisor conecta MetaMask y cambia a Sonic Testnet.
2. El servidor valida que la wallet esté **autorizada** en el contrato.
3. La wallet firma un mensaje (autoriza la subida del PDF) y luego firma la transacción
   `createCertificate` on-chain (paga su propio gas).

## IA y PDF automático

1. Al subir un PDF, el servidor extrae el texto (`unpdf`) y, si el PDF no trae capa de texto
   suficiente (certificados escaneados/imagen), aplica **OCR** (`pdftoppm` + `tesseract`).
   Luego **Groq** devuelve `{ recipientName, eventName, grade, issueDate }` para prellenar.
2. Los campos quedan editables: **siempre se revisan antes de emitir**.
3. Por defecto el sistema **genera el PDF** (`pdfkit`) a partir de los datos revisados, así el
   documento y el registro on-chain coinciden. Se puede desactivar para usar el PDF subido.
4. La extracción es best-effort (PDFs de texto). Los PDF escaneados/imagen requerirían OCR.

> Privacidad: el texto del PDF se envía a Groq. Se puede desactivar con `AI_EXTRACT_ENABLED=false`.

## Contrato (`contracts/`)

- `CertificateRegistry.sol`: emisión restringida a emisores autorizados, `revoke/reactivate`,
  eventos y verificación. Solidity 0.8.24 + Foundry.
- **Tests**: `test/CertificateRegistry.t.sol` (20 pruebas: control de acceso, emisión, fechas,
  revocación/reactivación, contadores, eventos y fuzz).

```bash
cd contracts
forge test -vv
```

### Despliegue

```bash
cd contracts
cp .env.example .env      # PRIVATE_KEY (owner) + DEMO_ISSUER_ADDRESS
./deploy.sh               # despliega, autoriza al emisor demo y actualiza ambos repos
```

## Variables de entorno (Vercel / local)

Ver `.env.example`. En Vercel: Project Settings → Environment Variables.

- `CERTI_CONTRACT_ADDRESS`, `SONIC_RPC_URL`
- `DEMO_ISSUER_ADDRESS`, `DEMO_ISSUER_PRIVATE_KEY` (solo servidor)
- `STORAGE_PROVIDER` (`filebase` | `pinata`)
- `FILEBASE_BUCKET`, `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_GATEWAY`
  (o `PINATA_JWT` si usas `STORAGE_PROVIDER=pinata`)
- `TRIAL_LIMIT` (default 2)
- `AI_EXTRACT_ENABLED`, `GROQ_API_KEY`, `GROQ_MODEL`, `EXTRACT_LIMIT`
- `KV_REST_API_URL`, `KV_REST_API_TOKEN`

## Desarrollo

```bash
npm install
# exporta las variables de .env en tu shell (Remix no carga .env automáticamente)
npm run dev      # http://localhost:3000
npm run build && npm start
```

## Seguridad

- PDF validado por firma mágica (`%PDF-`) y tamaño máximo (5 MB).
- La subida de PDF del modo institución exige **firma EIP-191** de una wallet autorizada
  (evita abusar del Pinata del proyecto).
- Claves privadas y credenciales de storage (`FILEBASE_*` / `PINATA_JWT`) viven solo en el servidor; nunca en el cliente.
- Comprobación de mismo origen (anti-CSRF) en las rutas de emisión.
- El emisor demo es una wallet de **testnet**; no usar claves de mainnet en el servidor.
