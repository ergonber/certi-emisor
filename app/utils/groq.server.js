// Extracción de campos con Groq (solo servidor). No expone la API key al cliente.
const ENDPOINT = "https://api.groq.com/openai/v1/chat/completions";

export function isAiEnabled() {
  return Boolean(process.env.GROQ_API_KEY) && process.env.AI_EXTRACT_ENABLED !== "false";
}

const clean = (v, max) => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (!t || t.toLowerCase() === "null" || t.toLowerCase() === "n/a") return null;
  return t.slice(0, max);
};

function normalizeDate(v) {
  if (typeof v !== "string") return null;
  const t = v.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function sanitize(o) {
  return {
    recipientName: clean(o.recipientName, 120),
    eventName: clean(o.eventName, 160),
    grade: clean(o.grade, 60),
    issueDate: normalizeDate(o.issueDate),
  };
}

export async function extractFieldsFromText(text) {
  if (!isAiEnabled()) throw new Error("La extracción con IA no está habilitada (configura GROQ_API_KEY).");

  const system = [
    "Eres un extractor de datos de certificados academicos (en espanol o ingles).",
    "Devuelve SOLO un objeto JSON con estas claves exactas:",
    '"recipientName", "eventName", "grade", "issueDate".',
    "recipientName: nombre completo del estudiante.",
    "eventName: nombre del curso, programa o evento; puede estar dentro de una frase como 'for completing the Cyber Threat Management course'.",
    "grade: nota o calificacion; si el texto indica que completo/aprobo/logro ('successfully completed', 'has successfully achieved', 'passed', 'aprobo'), usa 'Aprobado'.",
    "issueDate: fecha de emision en formato YYYY-MM-DD; interpreta formatos como 'Issued on: Dec 09, 2026' o '10 de diciembre de 2026'.",
    "Ejemplo 1: 'Ernesto Gonzales ... Certificate of Course Completion ... has successfully achieved ... for completing the Cyber Threat Management course ... Issued on: Dec 09, 2026' ->",
    '{"recipientName":"Ernesto Gonzales","eventName":"Cyber Threat Management","grade":"Aprobado","issueDate":"2026-12-09"}.',
    "Ejemplo 2: 'Certificado otorgado a Ana Torres por completar el Diplomado en Ciencia de Datos con nota 18/20. Fecha: 10 de diciembre de 2026' ->",
    '{"recipientName":"Ana Torres","eventName":"Diplomado en Ciencia de Datos","grade":"18/20","issueDate":"2026-12-10"}.',
    "Si un dato realmente no aparece, usa null. No inventes. No agregues texto fuera del JSON.",
  ].join(" ");

  const body = {
    model: process.env.GROQ_MODEL || "openai/gpt-oss-20b",
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      { role: "system", content: system },
      { role: "user", content: `Texto del certificado:\n"""${text}"""` },
    ],
  };

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Groq respondió ${res.status}: ${detail.slice(0, 180)}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content || "{}";
  let parsed = {};
  try {
    parsed = JSON.parse(content);
  } catch {
    parsed = {};
  }
  return sanitize(parsed);
}
