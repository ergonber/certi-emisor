import { useState, useEffect, useCallback } from "react";
import { CERTIFICATE_REGISTRY_ABI } from "../utils/abi";
import { CONFIG, CONTRACT_ADDRESS, VERIFIER_URL, TRIAL_LIMIT, explorerTx, explorerAddress } from "../config";

const ZERO = "0x0000000000000000000000000000000000000000";
const configured = CONTRACT_ADDRESS && CONTRACT_ADDRESS !== ZERO;

const today = () => new Date().toISOString().slice(0, 10);
const EMPTY = { recipientName: "", eventName: "", grade: "", issueDate: today() };
const dateToUnix = (v) => {
  if (!v) return 0;
  const ms = new Date(`${v}T00:00:00Z`).getTime();
  return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
};

function IconCheck(props) {
  return (<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M20 6 9 17l-5-5" /></svg>);
}
function IconShield(props) {
  return (<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" /><path d="m9 12 2 2 4-4" /></svg>);
}
function IconUpload(props) {
  return (<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>);
}
function IconWallet(props) {
  return (<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h15a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5" /><path d="M18 12h.01" /></svg>);
}

const OCR_CDN = {
  pdfjs: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
  pdfWorker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
  tesseract: "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
  tesseractWorker: "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/worker.min.js",
  tesseractCore: "https://cdn.jsdelivr.net/npm/tesseract.js-core@5",
  lang: "https://tessdata.projectnaptha.com/4.0.0",
};

function loadScript(src, globalName) {
  if (typeof window === "undefined") return Promise.reject(new Error("No disponible en servidor"));
  if (window[globalName]) return Promise.resolve(window[globalName]);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-src="${src}"]`);
    const onLoad = () => (window[globalName] ? resolve(window[globalName]) : reject(new Error(`No cargó ${globalName}`)));
    const onError = () => reject(new Error(`Error cargando ${src}`));
    if (existing) {
      existing.addEventListener("load", onLoad);
      existing.addEventListener("error", onError);
      return;
    }
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.dataset.src = src;
    s.addEventListener("load", onLoad);
    s.addEventListener("error", onError);
    document.head.appendChild(s);
  });
}

async function browserOcr(file, onProgress) {
  const pdfjsLib = await loadScript(OCR_CDN.pdfjs, "pdfjsLib");
  if (pdfjsLib.GlobalWorkerOptions) pdfjsLib.GlobalWorkerOptions.workerSrc = OCR_CDN.pdfWorker;

  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  let canvas;
  try {
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(2, 1500 / base.width);
    const viewport = page.getViewport({ scale });
    canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d");
    await page.render({ canvasContext: ctx, viewport }).promise;
  } finally {
    try { if (pdf.destroy) await pdf.destroy(); } catch { /* noop */ }
  }

  const Tesseract = await loadScript(OCR_CDN.tesseract, "Tesseract");
  const worker = await Tesseract.createWorker("eng+spa", 1, {
    workerPath: OCR_CDN.tesseractWorker,
    corePath: OCR_CDN.tesseractCore,
    langPath: OCR_CDN.lang,
    logger: (m) => {
      if (onProgress && m && m.status === "recognizing text") onProgress(Math.round((m.progress || 0) * 100));
    },
  });
  try {
    const { data: out } = await worker.recognize(canvas);
    return String(out && out.text ? out.text : "");
  } finally {
    try { await worker.terminate(); } catch { /* noop */ }
  }
}

export default function Home() {
  const [mode, setMode] = useState("demo");
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [trial, setTrial] = useState({ limit: TRIAL_LIMIT, used: 0, remaining: TRIAL_LIMIT, total: null });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [useStandardPdf, setUseStandardPdf] = useState(true);
  const [extracting, setExtracting] = useState(false);
  const [extractMsg, setExtractMsg] = useState("");
  const [aiDisabled, setAiDisabled] = useState(false);

  const [account, setAccount] = useState(null);
  const [web3, setWeb3] = useState(null);
  const [chainId, setChainId] = useState(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [connecting, setConnecting] = useState(false);

  const isCorrectNetwork = chainId === CONFIG.CHAIN_ID;

  const refreshTrial = useCallback(async () => {
    try {
      const res = await fetch("/api/trial", { cache: "no-store" });
      if (res.ok) setTrial(await res.json());
    } catch { /* silencioso */ }
  }, []);

  const checkAuthorized = useCallback(async (instance, addr) => {
    if (!configured || !instance || !addr) return setIsAuthorized(false);
    try {
      const contract = new instance.eth.Contract(CERTIFICATE_REGISTRY_ABI, CONTRACT_ADDRESS);
      const ok = await contract.methods.authorizedIssuers(addr).call();
      setIsAuthorized(Boolean(ok));
    } catch {
      setIsAuthorized(false);
    }
  }, []);

  useEffect(() => { refreshTrial(); }, [refreshTrial]);

  useEffect(() => {
    const restore = async () => {
      if (!window.ethereum) return;
      try {
        const accounts = await window.ethereum.request({ method: "eth_accounts" });
        if (accounts.length) {
          const { default: Web3 } = await import("web3");
          const instance = new Web3(window.ethereum);
          const id = Number(await instance.eth.getChainId());
          setWeb3(instance);
          setAccount(accounts[0]);
          setChainId(id);
          if (id === CONFIG.CHAIN_ID) checkAuthorized(instance, accounts[0]);
        }
      } catch { /* silencioso */ }
    };
    restore();

    const onAccounts = (accounts) => {
      if (!accounts.length) { setAccount(null); setWeb3(null); setChainId(null); setIsAuthorized(false); }
      else setAccount(accounts[0]);
    };
    const onChain = () => window.location.reload();
    if (window.ethereum) {
      window.ethereum.on("accountsChanged", onAccounts);
      window.ethereum.on("chainChanged", onChain);
    }
    return () => {
      if (window.ethereum) {
        window.ethereum.removeListener("accountsChanged", onAccounts);
        window.ethereum.removeListener("chainChanged", onChain);
      }
    };
  }, [checkAuthorized]);

  useEffect(() => {
    if (web3 && account && isCorrectNetwork) checkAuthorized(web3, account);
  }, [web3, account, isCorrectNetwork, checkAuthorized]);

  const switchToSonic = async () => {
    try {
      await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: CONFIG.CHAIN_ID_HEX }] });
    } catch (err) {
      if (err.code === 4902) {
        await window.ethereum.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: CONFIG.CHAIN_ID_HEX,
            chainName: CONFIG.CHAIN_NAME,
            nativeCurrency: CONFIG.NATIVE_CURRENCY,
            rpcUrls: [CONFIG.RPC_URL],
            blockExplorerUrls: [`${CONFIG.EXPLORER_URL}/`],
          }],
        });
      } else throw err;
    }
  };

  const connectWallet = async () => {
    if (!window.ethereum) return setError("Instala MetaMask para usar el modo institución.");
    setError("");
    setConnecting(true);
    try {
      const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
      const { default: Web3 } = await import("web3");
      const instance = new Web3(window.ethereum);
      const id = Number(await instance.eth.getChainId());
      if (id !== CONFIG.CHAIN_ID) await switchToSonic();
      setWeb3(instance);
      setAccount(accounts[0]);
      setChainId(id);
      if (id === CONFIG.CHAIN_ID) checkAuthorized(instance, accounts[0]);
    } catch (err) {
      if (err.code !== 4001) setError(err.message || "No se pudo conectar la wallet.");
    } finally {
      setConnecting(false);
    }
  };

  const disconnect = () => { setAccount(null); setWeb3(null); setChainId(null); setIsAuthorized(false); };

  const onChange = (e) => setForm((p) => ({ ...p, [e.target.name]: e.target.value }));

  const mergeFields = (base, extra) => ({
    recipientName: base.recipientName || extra.recipientName,
    eventName: base.eventName || extra.eventName,
    grade: base.grade || extra.grade,
    issueDate: base.issueDate || extra.issueDate,
  });

  const runExtract = async (f) => {
    setExtracting(true);
    setExtractMsg("");
    try {
      const body = new FormData();
      body.append("pdf", f);
      const res = await fetch("/api/extract", { method: "POST", body });
      const data = await res.json().catch(() => ({}));

      if (res.status === 503) {
        setAiDisabled(true);
        setExtractMsg(data.error || "La extracción con IA no está habilitada en el servidor.");
        return;
      }

      let fields = res.ok && data.ok && data.fields ? data.fields : {};

      // Si el PDF no trae curso/nota como texto, aplicamos OCR en el navegador
      // y pedimos a Groq que interprete ese texto.
      if (!fields.eventName || !fields.grade) {
        setExtractMsg("Aplicando OCR en el navegador… puede tardar unos segundos.");
        try {
          const ocrText = await browserOcr(f, (pct) =>
            setExtractMsg(`Aplicando OCR en el navegador… ${pct}%`)
          );
          if (ocrText && ocrText.trim().length > 20) {
            const pb = new FormData();
            pb.append("text", ocrText);
            const pres = await fetch("/api/parse", { method: "POST", body: pb });
            const pdata = await pres.json().catch(() => ({}));
            if (pres.ok && pdata.ok) fields = mergeFields(fields, pdata.fields || {});
            else setExtractMsg(pdata.error || "El OCR no devolvió datos interpretables.");
          }
        } catch (ocrErr) {
          console.warn("OCR en navegador falló:", ocrErr);
        }
      }

      const flds = fields || {};
      setForm((p) => ({
        ...p,
        recipientName: flds.recipientName || p.recipientName,
        eventName: flds.eventName || p.eventName,
        grade: flds.grade || p.grade,
        issueDate: flds.issueDate || p.issueDate,
      }));

      const found = [flds.recipientName, flds.eventName, flds.grade, flds.issueDate].filter(Boolean).length;
      const missingCore = !flds.eventName || !flds.grade;
      setExtractMsg(
        !found
          ? "No se detectaron datos claros; completa los campos manualmente."
          : missingCore
          ? "Se extrajeron algunos datos. El curso o la nota no se pudieron leer; complétalos manualmente."
          : "Datos extraídos por IA (texto + OCR). Revísalos y corrígelos antes de emitir."
      );
    } catch (err) {
      setExtractMsg(err.message || "No se pudo extraer la información.");
    } finally {
      setExtracting(false);
    }
  };

  const onFile = (e) => {
    const f = e.target.files?.[0] || null;
    setFileError("");
    setExtractMsg("");
    if (!f) return setFile(null);
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) return (setFileError("El archivo debe ser un PDF."), setFile(null));
    if (f.size > 5 * 1024 * 1024) return (setFileError("El PDF supera el máximo de 5 MB."), setFile(null));
    setFile(f);
    if (!aiDisabled) runExtract(f);
  };

  const refresh = () => { setForm({ ...EMPTY, issueDate: today() }); setFile(null); };

  const emitDemo = async () => {
    const body = new FormData();
    body.append("recipientName", form.recipientName);
    body.append("eventName", form.eventName);
    body.append("grade", form.grade);
    body.append("issueDate", form.issueDate);
    body.append("generatePdf", useStandardPdf ? "true" : "false");
    if (file) body.append("pdf", file);

    const res = await fetch("/api/emit", { method: "POST", body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || "No se pudo emitir el certificado.");

    setResult({ mode: "demo", ...data });
    refresh();
    refreshTrial();
  };

  const emitInstitution = async () => {
    if (!web3 || !account) throw new Error("Conecta tu wallet primero.");
    if (!isCorrectNetwork) throw new Error("Cambia a Sonic Testnet.");
    if (!isAuthorized) throw new Error("Tu wallet no está autorizada para emitir.");

    const message = `CertiEmisor upload | issuer:${account} | ts:${Date.now()}`;
    const hexMessage = web3.utils.utf8ToHex(message);
    const signature = await window.ethereum.request({ method: "personal_sign", params: [hexMessage, account] });

    const body = new FormData();
    if (file) body.append("pdf", file);
    body.append("generatePdf", useStandardPdf ? "true" : "false");
    body.append("recipientName", form.recipientName);
    body.append("eventName", form.eventName);
    body.append("grade", form.grade);
    body.append("issueDate", form.issueDate);
    body.append("issuerAddress", account);
    body.append("message", message);
    body.append("signature", signature);

    const res = await fetch("/api/upload", { method: "POST", body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || "No se pudo subir el PDF.");

    const contract = new web3.eth.Contract(CERTIFICATE_REGISTRY_ABI, CONTRACT_ADDRESS);
    const issueDate = dateToUnix(form.issueDate);
    const receipt = await contract.methods
      .createCertificate(form.recipientName, form.eventName, form.grade, issueDate, data.cid)
      .send({ from: account });

    const rawId = receipt.events?.CertificateCreated?.returnValues?.certificateId;
    const certificateId = rawId != null ? Number(rawId) : null;

    setResult({
      mode: "institution",
      ok: true,
      certificateId,
      transactionHash: receipt.transactionHash,
      blockNumber: Number(receipt.blockNumber),
      cid: data.cid,
      pdfUrl: data.pdfUrl,
      recipientName: form.recipientName,
      eventName: form.eventName,
      grade: form.grade,
      issueDate,
    });
    refresh();
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setResult(null);
    if (!useStandardPdf && !file) return setError("Adjunta el PDF o activa “Generar certificado estándar”.");
    if (!form.recipientName || !form.eventName || !form.grade) return setError("Completa nombre, curso y nota.");
    if (!configured) return setError("Falta configurar la dirección del contrato.");
    if (mode === "demo" && trial.remaining <= 0) return setError("Alcanzaste el límite de pruebas para esta IP.");

    setSubmitting(true);
    try {
      if (mode === "demo") await emitDemo();
      else await emitInstitution();
    } catch (err) {
      setError(err.message || "No se pudo emitir el certificado.");
    } finally {
      setSubmitting(false);
    }
  };

  const verifyUrl = result ? `${VERIFIER_URL}/?id=${result.certificateId}` : VERIFIER_URL;
  const pdfUrl = result?.pdfUrl || (result?.cid ? `https://gateway.pinata.cloud/ipfs/${result.cid}` : null);

  const canSubmit =
    !submitting &&
    (useStandardPdf || file) &&
    form.recipientName &&
    form.eventName &&
    form.grade &&
    (mode === "demo"
      ? trial.remaining > 0
      : Boolean(account && isAuthorized && isCorrectNetwork));

  return (
    <div className="page">
      <nav className="nav">
        <div className="brand">
          <span className="brand-mark"><IconShield /></span>
          <span className="brand-name">CertiEmisor</span>
        </div>
        <a className="nav-link" href={VERIFIER_URL} target="_blank" rel="noopener noreferrer">Verificar un certificado</a>
      </nav>

      <section className="hero">
        <span className="eyebrow">Certificados académicos en blockchain</span>
        <h1>Emite certificados que nadie puede falsificar ni borrar</h1>
        <p>Emisión y verificación sobre <strong>{CONFIG.CHAIN_NAME}</strong>, con el documento inmutable en IPFS. Verificación pública en segundos.</p>
        <div className="badges">
          <span className="badge"><IconCheck /> Inmutable</span>
          <span className="badge"><IconCheck /> Verificable</span>
          <span className="badge"><IconCheck /> Revocable</span>
        </div>
      </section>

      <div className="tabs">
        <button className={`tab ${mode === "demo" ? "active" : ""}`} onClick={() => { setMode("demo"); setError(""); setResult(null); }}>
          Demo · 2 gratis
        </button>
        <button className={`tab ${mode === "institution" ? "active" : ""}`} onClick={() => { setMode("institution"); setError(""); setResult(null); }}>
          Institución · mi wallet
        </button>
      </div>

      <section className="grid">
        <div className="card form-card">
          <div className="card-head">
            <h2>{mode === "demo" ? "Emitir certificado de prueba" : "Emitir con mi institución"}</h2>
            {mode === "demo" ? (
              <span className={`trial-pill ${trial.remaining <= 0 ? "danger" : ""}`}>
                Pruebas gratis: {Math.min(trial.used, trial.limit)}/{trial.limit}
              </span>
            ) : (
              <span className="trial-pill">On-chain con tu wallet</span>
            )}
          </div>

          {mode === "demo" ? (
            trial.remaining <= 0 ? (
              <div className="notice danger">Ya usaste tus {trial.limit} certificados de prueba. Cambia a “Institución” o contacta para habilitar tu cuenta.</div>
            ) : (
              <div className="notice">Te quedan <strong>{trial.remaining}</strong> certificado(s) de prueba gratis. La emisión la firma el servidor.</div>
            )
          ) : (
            <div className="wallet-panel">
              {!account ? (
                <button className="btn-wallet" onClick={connectWallet} disabled={connecting}>
                  <IconWallet /> {connecting ? "Conectando..." : "Conectar MetaMask"}
                </button>
              ) : (
                <div className="wallet-info">
                  <span className={`chip ${isCorrectNetwork ? "ok" : "bad"}`}>{isCorrectNetwork ? "Sonic Testnet" : "Red incorrecta"}</span>
                  <span className="addr">{account.slice(0, 6)}...{account.slice(-4)}</span>
                  <span className={`chip ${isAuthorized ? "ok" : "bad"}`}>{isAuthorized ? "Emisor autorizado" : "No autorizado"}</span>
                  <button className="btn-mini" onClick={disconnect}>Desconectar</button>
                </div>
              )}
              {account && !isCorrectNetwork && (
                <button className="btn-wallet" onClick={switchToSonic} style={{ marginTop: 10 }}>Cambiar a {CONFIG.CHAIN_NAME}</button>
              )}
              {account && isCorrectNetwork && !isAuthorized && (
                <p className="field-error">Esta wallet no está autorizada. El owner del contrato debe autorizarla.</p>
              )}
            </div>
          )}

          <form onSubmit={submit} className="form">
            <div className="row2">
              <label>Nombre del estudiante
                <input name="recipientName" value={form.recipientName} onChange={onChange} placeholder="Nombre completo" required maxLength={120} disabled={submitting} />
              </label>
              <label>Curso o evento
                <input name="eventName" value={form.eventName} onChange={onChange} placeholder="Ej: Diplomado en Ciencia de Datos" required maxLength={160} disabled={submitting} />
              </label>
              <label>Nota / calificación
                <input name="grade" value={form.grade} onChange={onChange} placeholder="Ej: Aprobado · 18/20" required maxLength={60} disabled={submitting} />
              </label>
              <label>Fecha de emisión
                <input type="date" name="issueDate" value={form.issueDate} onChange={onChange} disabled={submitting} />
              </label>
            </div>

            <label className="toggle-row">
              <input type="checkbox" checked={useStandardPdf} onChange={(e) => setUseStandardPdf(e.target.checked)} disabled={submitting} />
              <span>
                <strong>Generar el certificado automáticamente</strong>
                <small>
                  {useStandardPdf
                    ? "El sistema crea el PDF a partir de estos datos (recomendado: PDF y blockchain siempre coinciden)."
                    : "Se usará el PDF que subas; asegúrate de que sus datos coincidan."}
                </small>
              </span>
            </label>

            <label className="dropzone">
              <input type="file" accept="application/pdf" onChange={onFile} disabled={submitting} hidden />
              <span className="dz-icon"><IconUpload /></span>
              <span className="dz-text">
                {extracting
                  ? "Leyendo el PDF con IA..."
                  : file
                  ? file.name
                  : useStandardPdf
                  ? "Sube un PDF para autocompletar con IA (opcional)"
                  : "Sube el certificado en PDF (obligatorio, máx. 5 MB)"}
                <small>
                  {extracting
                    ? "Extrayendo nombre, curso, nota y fecha"
                    : file
                    ? `${(file.size / 1024).toFixed(0)} KB · se guardará en IPFS`
                    : useStandardPdf
                    ? "El PDF final lo genera el sistema con los datos revisados"
                    : "Se almacena de forma inmutable en IPFS"}
                </small>
              </span>
            </label>
            {fileError && <p className="field-error">{fileError}</p>}
            {extractMsg && <div className="notice">{extractMsg}</div>}
            {error && <div className="notice danger">{error}</div>}

            <button type="submit" className="btn-primary" disabled={!canSubmit}>
              {submitting
                ? mode === "demo" ? "Emitiendo..." : "Firmando y emitiendo..."
                : mode === "demo" ? "Emitir certificado de prueba" : "Emitir y firmar con MetaMask"}
            </button>
            <p className="fineprint">
              {mode === "demo"
                ? "El servidor firma con una wallet emisora autorizada. No necesitas MetaMask ni gas."
                : "Subirás el PDF y firmarás la transacción con tu wallet autorizada. Tú pagas el gas."}
            </p>
          </form>
        </div>

        <aside className="side">
          <div className="card side-card">
            <h3>Cómo funciona</h3>
            <ol className="steps">
              <li><span>1</span> Subes el PDF y los datos del estudiante.</li>
              <li><span>2</span> El documento se ancla en IPFS y se registra on-chain.</li>
              <li><span>3</span> Recibes un ID único y un enlace de verificación.</li>
            </ol>
          </div>
          <div className="card side-card">
            <h3>Garantías</h3>
            <ul className="checks">
              <li><IconCheck /> Registro inmutable en blockchain</li>
              <li><IconCheck /> Documento íntegro vía huella IPFS</li>
              <li><IconCheck /> Revocación y estado en tiempo real</li>
              <li><IconCheck /> Verificación pública sin cuenta</li>
            </ul>
          </div>
        </aside>
      </section>

      {result && (
        <section className="card result">
          <div className="result-head">
            <span className="ok-badge"><IconCheck /> Certificado emitido</span>
            <span className="cid">ID #{result.certificateId}</span>
          </div>
          <div className="result-grid">
            <div><span>Estudiante</span><strong>{result.recipientName}</strong></div>
            <div><span>Curso</span><strong>{result.eventName}</strong></div>
            <div><span>CID IPFS</span><strong className="mono">{result.cid?.slice(0, 22)}...</strong></div>
            <div><span>Modo</span><strong>{result.mode === "demo" ? "Demo emitido por el servidor" : "Institución (MetaMask)"}</strong></div>
          </div>
          <div className="result-actions">
            <a className="btn-primary" href={verifyUrl} target="_blank" rel="noopener noreferrer">Verificar este certificado</a>
            {pdfUrl && <a className="btn-ghost" href={pdfUrl} target="_blank" rel="noopener noreferrer">Ver PDF</a>}
            {result.transactionHash && <a className="btn-ghost" href={explorerTx(result.transactionHash)} target="_blank" rel="noopener noreferrer">Ver transacción</a>}
            <a className="btn-ghost" href={explorerAddress(result.contract || trial.contract || CONTRACT_ADDRESS)} target="_blank" rel="noopener noreferrer">Ver contrato</a>
          </div>
        </section>
      )}

      <footer className="footer">
        <span>{CONFIG.CHAIN_NAME} · ChainID {CONFIG.CHAIN_ID}</span>
        <span>CertiEmisor · Emisión y verificación de certificados</span>
      </footer>

      <style jsx global>{`
        :root {
          --navy: #0a1f44; --navy-2: #102a56; --blue: #1b4fd8; --blue-600: #1740b0;
          --gold: #ffc72c; --gold-deep: #d99a00; --ink: #0f172a; --muted: #5b6b86;
          --line: #e2e8f0; --bg: #f4f7fc;
        }
        * { box-sizing: border-box; }
        body {
          margin: 0;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          background:
            radial-gradient(1200px 500px at 10% -10%, #e6eeff 0%, transparent 60%),
            radial-gradient(900px 400px at 100% 0%, #fff4cc 0%, transparent 55%),
            var(--bg);
          color: var(--ink);
        }
      `}</style>

      <style jsx>{`
        .page { max-width: 1120px; margin: 0 auto; padding: 24px 20px 60px; }
        .nav { display: flex; justify-content: space-between; align-items: center; padding: 8px 0 24px; }
        .brand { display: flex; align-items: center; gap: 10px; }
        .brand-mark { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 10px; background: var(--navy); color: var(--gold); }
        .brand-name { font-weight: 800; font-size: 20px; color: var(--navy); letter-spacing: -0.02em; }
        .nav-link { color: var(--blue); font-weight: 700; text-decoration: none; font-size: 14px; }
        .nav-link:hover { text-decoration: underline; }

        .hero { text-align: center; padding: 22px 10px 6px; }
        .eyebrow { display: inline-block; font-size: 12px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--gold-deep); background: #fff7da; border: 1px solid #ffe49a; padding: 6px 12px; border-radius: 999px; }
        .hero h1 { font-size: clamp(1.8rem, 4vw, 2.9rem); line-height: 1.1; margin: 16px auto 12px; max-width: 820px; color: var(--navy); letter-spacing: -0.03em; }
        .hero p { max-width: 640px; margin: 0 auto; color: var(--muted); font-size: 17px; line-height: 1.6; }
        .badges { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 18px; }
        .badge { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: var(--navy); background: #fff; border: 1px solid var(--line); padding: 7px 12px; border-radius: 999px; }
        .badge :global(svg) { color: #1a9c5b; }

        .tabs { display: flex; gap: 8px; justify-content: center; margin: 26px 0 4px; background: #e9eefb; padding: 6px; border-radius: 14px; width: fit-content; margin-left: auto; margin-right: auto; border: 1px solid #d8e1f5; }
        .tab { border: none; background: transparent; padding: 10px 18px; border-radius: 10px; font-weight: 800; font-size: 14px; color: #3d4d6b; cursor: pointer; }
        .tab.active { background: var(--navy); color: #fff; box-shadow: 0 8px 18px rgba(10,31,68,.25); }

        .grid { display: grid; grid-template-columns: 1.6fr 1fr; gap: 22px; margin-top: 22px; align-items: start; }
        .card { background: #fff; border: 1px solid var(--line); border-radius: 18px; box-shadow: 0 18px 50px rgba(10,31,68,.08); }
        .form-card { padding: 26px; }
        .card-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; }
        .card-head h2 { margin: 0; font-size: 22px; color: var(--navy); }
        .trial-pill { font-size: 12px; font-weight: 800; color: var(--navy); background: #fff7da; border: 1px solid #ffe49a; padding: 6px 12px; border-radius: 999px; }
        .trial-pill.danger { color: #9a1c1c; background: #ffe6e6; border-color: #ffbcbc; }

        .wallet-panel { background: #f7f9fe; border: 1px solid var(--line); border-radius: 12px; padding: 14px; margin-bottom: 16px; }
        .wallet-info { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
        .chip { font-size: 12px; font-weight: 800; padding: 5px 10px; border-radius: 999px; }
        .chip.ok { background: #e7f7ee; color: #0f6b3f; border: 1px solid #b9eccd; }
        .chip.bad { background: #ffecec; color: #8a1616; border: 1px solid #ffc9c9; }
        .addr { font-family: monospace; background: #fff; border: 1px solid var(--line); padding: 5px 10px; border-radius: 8px; font-weight: 700; color: var(--navy); }
        .btn-wallet { display: inline-flex; align-items: center; gap: 8px; padding: 11px 18px; background: var(--navy); color: #fff; border: none; border-radius: 10px; font-weight: 800; cursor: pointer; }
        .btn-wallet:disabled { opacity: .7; cursor: not-allowed; }
        .btn-mini { background: #fff; border: 1px solid var(--line); color: var(--navy); border-radius: 8px; padding: 5px 10px; font-weight: 700; cursor: pointer; font-size: 12px; }

        .notice { font-size: 13px; color: var(--navy-2); background: #eef4ff; border: 1px solid #d6e4ff; border-radius: 10px; padding: 10px 12px; margin-bottom: 14px; }
        .notice.danger { color: #8a1616; background: #ffecec; border-color: #ffc9c9; }
        .field-error { color: #b42318; font-size: 13px; margin: 6px 0 0; }

        .form { display: flex; flex-direction: column; gap: 16px; }
        .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
        label { display: flex; flex-direction: column; gap: 7px; font-size: 13px; font-weight: 700; color: var(--navy-2); }
        input { padding: 12px 14px; border: 1.5px solid var(--line); border-radius: 10px; font-size: 15px; color: var(--ink); background: #fbfcff; }
        input:focus { outline: none; border-color: var(--blue); box-shadow: 0 0 0 3px rgba(27,79,216,.14); background: #fff; }
        input:disabled { opacity: .65; }

        .toggle-row { flex-direction: row; align-items: flex-start; gap: 10px; background: #f7f9fe; border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; cursor: pointer; }
        .toggle-row input { width: 18px; height: 18px; margin-top: 2px; accent-color: var(--blue); }
        .toggle-row span { display: flex; flex-direction: column; gap: 2px; }
        .toggle-row strong { color: var(--navy); font-size: 14px; }
        .toggle-row small { color: var(--muted); font-weight: 500; }
        .dropzone { flex-direction: row; align-items: center; gap: 14px; padding: 18px; border: 2px dashed #c7d6f2; border-radius: 12px; background: #f7faff; cursor: pointer; transition: .15s; }
        .dropzone:hover { border-color: var(--blue); background: #f0f6ff; }
        .dz-icon { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 10px; background: var(--navy); color: var(--gold); flex: none; }
        .dz-text { display: flex; flex-direction: column; gap: 3px; color: var(--navy); font-weight: 700; }
        .dz-text small { color: var(--muted); font-weight: 500; }

        .btn-primary { display: inline-flex; justify-content: center; align-items: center; gap: 8px; padding: 14px 22px; background: linear-gradient(180deg, var(--gold) 0%, var(--gold-deep) 100%); color: #1a1500; border: none; border-radius: 12px; font-size: 15px; font-weight: 800; cursor: pointer; text-decoration: none; box-shadow: 0 10px 24px rgba(217,154,0,.28); }
        .btn-primary:hover { filter: brightness(1.03); transform: translateY(-1px); }
        .btn-primary:disabled { filter: grayscale(.4) opacity(.6); cursor: not-allowed; transform: none; box-shadow: none; }
        .btn-ghost { display: inline-flex; justify-content: center; align-items: center; padding: 12px 18px; border: 1.5px solid var(--line); border-radius: 12px; color: var(--navy); font-weight: 700; text-decoration: none; background: #fff; }
        .btn-ghost:hover { border-color: var(--blue); color: var(--blue); }
        .fineprint { font-size: 12px; color: var(--muted); margin: 0; line-height: 1.5; }

        .side { display: flex; flex-direction: column; gap: 18px; }
        .side-card { padding: 22px; }
        .side-card h3 { margin: 0 0 14px; font-size: 17px; color: var(--navy); }
        .steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 14px; }
        .steps li { display: flex; gap: 12px; align-items: flex-start; color: var(--muted); font-size: 14px; line-height: 1.5; }
        .steps li span { flex: none; display: grid; place-items: center; width: 26px; height: 26px; border-radius: 8px; background: var(--navy); color: var(--gold); font-weight: 800; font-size: 13px; }
        .checks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 12px; }
        .checks li { display: flex; gap: 10px; align-items: center; font-size: 14px; color: var(--navy-2); font-weight: 600; }
        .checks li :global(svg) { color: #1a9c5b; flex: none; }

        .result { margin-top: 26px; padding: 26px; border-top: 4px solid var(--gold); }
        .result-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; margin-bottom: 18px; }
        .ok-badge { display: inline-flex; align-items: center; gap: 8px; font-weight: 800; color: #0f6b3f; background: #e7f7ee; border: 1px solid #b9eccd; padding: 8px 14px; border-radius: 999px; }
        .cid { font-family: monospace; font-weight: 800; color: var(--navy); background: #fff7da; border: 1px solid #ffe49a; padding: 8px 14px; border-radius: 999px; }
        .result-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 20px; }
        .result-grid > div { background: #f7f9fe; border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
        .result-grid span { font-size: 12px; color: var(--muted); font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
        .result-grid strong { color: var(--navy); font-size: 15px; }
        .mono { font-family: monospace; }
        .result-actions { display: flex; gap: 10px; flex-wrap: wrap; }

        .footer { margin-top: 40px; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; color: var(--muted); font-size: 12px; }

        @media (max-width: 900px) {
          .grid { grid-template-columns: 1fr; }
          .result-grid, .row2 { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}
