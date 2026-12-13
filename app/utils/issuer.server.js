// Firma server-side del emisor demo (wallet autorizada) en Sonic Testnet.
// NUNCA exponer este módulo al cliente: contiene el manejo de la clave privada.
import Web3 from "web3";
import { CERTIFICATE_REGISTRY_ABI } from "./abi";
import { CONTRACT_ADDRESS, CONFIG } from "../config";

const ZERO = "0x0000000000000000000000000000000000000000";

function resolveContract() {
  const address = process.env.CERTI_CONTRACT_ADDRESS || CONTRACT_ADDRESS;
  if (!address || address === ZERO) {
    throw new Error("El contrato no está configurado (CERTI_CONTRACT_ADDRESS).");
  }
  return address;
}

function rpcUrl() {
  return process.env.SONIC_RPC_URL || CONFIG.RPC_URL;
}

function readProvider() {
  return new Web3(new Web3.providers.HttpProvider(rpcUrl()));
}

export async function getTotalOnChain() {
  const web3 = readProvider();
  const contract = new web3.eth.Contract(CERTIFICATE_REGISTRY_ABI, resolveContract());
  const total = await contract.methods.getTotalCertificates().call();
  return Number(total);
}

export async function isAuthorizedIssuer(address) {
  const web3 = readProvider();
  const contract = new web3.eth.Contract(CERTIFICATE_REGISTRY_ABI, resolveContract());
  const ok = await contract.methods.authorizedIssuers(address).call();
  return Boolean(ok);
}

/**
 * Emite un certificado firmando con DEMO_ISSUER_PRIVATE_KEY (paga el gas el servidor).
 * @returns {{ certificateId: number|string, transactionHash: string, blockNumber: number }}
 */
function normalizePrivateKey(value) {
  let key = String(value || "").trim().replace(/^["']|["']$/g, "").replace(/\s+/g, "");
  if (key && !key.startsWith("0x")) key = "0x" + key;
  return key;
}

export async function issueCertificateOnChain({ recipientName, eventName, grade, issueDate, cid }) {
  const privateKey = normalizePrivateKey(process.env.DEMO_ISSUER_PRIVATE_KEY);
  if (!privateKey) throw new Error("Falta configurar DEMO_ISSUER_PRIVATE_KEY en el servidor.");

  const address = resolveContract();
  const web3 = readProvider();
  const account = web3.eth.accounts.privateKeyToAccount(privateKey);
  web3.eth.accounts.wallet.add(account);

  const contract = new web3.eth.Contract(CERTIFICATE_REGISTRY_ABI, address);

  const authorized = await contract.methods.authorizedIssuers(account.address).call();
  if (!authorized) {
    throw new Error(`La wallet emisora ${account.address} no está autorizada en el contrato.`);
  }

  const method = contract.methods.createCertificate(
    recipientName,
    eventName,
    grade,
    String(issueDate || 0),
    cid
  );

  const gas = await method.estimateGas({ from: account.address });
  const receipt = await method.send({
    from: account.address,
    gas: Math.ceil(Number(gas) * 1.2),
  });

  const event = receipt.events && receipt.events.CertificateCreated;
  const certificateId = event ? event.returnValues.certificateId : null;

  return {
    certificateId: certificateId != null ? Number(certificateId) : null,
    transactionHash: receipt.transactionHash,
    blockNumber: Number(receipt.blockNumber),
  };
}
