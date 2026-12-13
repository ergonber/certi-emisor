// OCR de respaldo para PDFs sin capa de texto útil (solo servidor con binarios).
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const exec = promisify(execFile);

export function ocrEnabled() {
  return process.env.OCR_ENABLED !== "false";
}

export async function ocrPdfText(buffer, opts = {}) {
  const langs = opts.langs || process.env.OCR_LANGS || "eng+spa";
  const maxPages = Math.min(Number(opts.maxPages) || 2, 3);
  const dpi = Math.min(Number(opts.dpi) || 200, 250);

  const dir = await mkdtemp(path.join(os.tmpdir(), "certi-ocr-"));
  try {
    const pdfPath = path.join(dir, "in.pdf");
    await writeFile(pdfPath, buffer);

    const prefix = path.join(dir, "page");
    await exec(
      "pdftoppm",
      ["-png", "-r", String(dpi), "-f", "1", "-l", String(maxPages), pdfPath, prefix],
      { timeout: 30000, maxBuffer: 10 * 1024 * 1024 }
    );

    const files = (await readdir(dir)).filter((f) => f.startsWith("page") && f.endsWith(".png")).sort();
    let text = "";
    for (const f of files) {
      const { stdout } = await exec("tesseract", [path.join(dir, f), "stdout", "-l", langs], {
        timeout: 30000,
        maxBuffer: 20 * 1024 * 1024,
      });
      text += " " + stdout;
    }
    return text.replace(/\s+/g, " ").trim();
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
