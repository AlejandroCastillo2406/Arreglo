// src/utils/download.js
export async function downloadEndpoint({
  baseUrl,
  path,
  headers = {},
  fallbackName = "archivo",
}) {
  // Une URLs sin duplicar/quitar slash
  const fullUrl = joinUrl(baseUrl, path);

  const res = await fetch(fullUrl, { headers });
  if (!res.ok) {
    const msg = await safeText(res);
    throw new Error(msg || `HTTP ${res.status}`);
  }

  // Intenta obtener el nombre del archivo desde Content-Disposition
  const disp = res.headers.get("content-disposition") || "";
  const nameFromHeader = getFilenameFromDisposition(disp);
  const filename = nameFromHeader || fallbackName;

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// helpers locales
function getFilenameFromDisposition(disposition) {
  // Content-Disposition: attachment; filename="reporte.pdf"
  const m1 = /filename\*?=(?:UTF-8''|")?([^\";]+)/i.exec(disposition);
  if (m1 && m1[1]) {
    try {
      return decodeURIComponent(m1[1].replace(/\"/g, ""));
    } catch {
      return m1[1].replace(/\"/g, "");
    }
  }
  return null;
}

async function safeText(res) {
  try { return await res.text(); } catch { return ""; }
}

function joinUrl(base, path) {
  if (!base) return path;
  if (base.endsWith("/") && path.startsWith("/")) return base + path.slice(1);
  if (!base.endsWith("/") && !path.startsWith("/")) return base + "/" + path;
  return base + path;
}
