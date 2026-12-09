// Genera il PDF a partire dall'export statico in out/ (eseguire prima `next build`).
// Uso: node scripts/pdf.mjs [file.pdf] [template]   es. `latex` oppure `/latex`
// Senza template stampa il primo di lib/templates.ts.
// Serve out/ su una porta locale e stampa la pagina con Chrome headless.
import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { templates } from "../lib/templates.ts";

const root = resolve("out");
const output = resolve(process.argv[2] ?? "Flavio_Biondo_CV.pdf");

// Git Bash trasforma "/latex" in "C:/Program Files/Git/latex": si tiene solo l'ultima parte.
const arg = process.argv[3]?.replaceAll("\\", "/");
const name = arg === undefined ? null : arg.includes(":") ? arg.split("/").at(-1) : arg.replace(/^\/+/, "");
const route = name === null ? templates[0].href : `/${name}`;

const candidates = {
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
  win32: [
    `${process.env.PROGRAMFILES}/Google/Chrome/Application/chrome.exe`,
    `${process.env["PROGRAMFILES(X86)"]}/Google/Chrome/Application/chrome.exe`,
    `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    `${process.env["PROGRAMFILES(X86)"]}/Microsoft/Edge/Application/msedge.exe`,
  ],
  linux: ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"],
}[process.platform] ?? [];
const chrome = process.env.CHROME_PATH ?? candidates.find((p) => existsSync(p));
if (!chrome) {
  console.error("Chrome non trovato: imposta CHROME_PATH.");
  process.exit(1);
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const server = createServer(async (req, res) => {
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (path.endsWith("/")) path += "index.html";
  else if (!extname(path)) path += ".html";
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});

// Profilo separato: se Chrome è già aperto, senza questo la richiesta finisce alla finestra esistente.
const profile = await mkdtemp(join(tmpdir(), "cv-chrome-"));

server.listen(0, "127.0.0.1", () => {
  const { port } = server.address();
  execFile(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-pdf-header-footer",
      "--virtual-time-budget=5000",
      `--user-data-dir=${profile}`,
      `--print-to-pdf=${output}`,
      `http://127.0.0.1:${port}${route}`,
    ],
    async (err, _stdout, stderr) => {
      server.close();
      await rm(profile, { recursive: true, force: true }).catch(() => {});
      if (err) {
        console.error(stderr || err);
        process.exit(1);
      }
      console.log(`PDF creato: ${output} (${route})`);
    },
  );
});
