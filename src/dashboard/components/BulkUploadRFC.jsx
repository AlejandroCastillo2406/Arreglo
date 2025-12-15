const EXPECTED_HEADERS = ["RFC", "RAZÓN SOCIAL", "FECHA INICIO", "FECHA BAJA"];
const norm = (h = "") => h.trim().toUpperCase();

import * as XLSX from "xlsx";
import React, { useState, useRef } from "react";

const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{2,3}$/i;
const cleanRFC = (s = "") => s.trim().toUpperCase();

/**
 * Valida headers y regresa un mapa { header -> índice }
 * Solo RFC es obligatoria, el resto son opcionales.
 */
function validateHeaders(headersRaw) {
  const headers = headersRaw.map(norm);

  const indexByHeader = {};
  for (const expected of EXPECTED_HEADERS) {
    const idx = headers.findIndex((h) => h === expected);
    if (idx !== -1) {
      indexByHeader[expected] = idx;
    }
  }

  if (indexByHeader["RFC"] == null) {
    throw new Error("El archivo debe incluir al menos una columna llamada 'RFC'.");
  }

  return indexByHeader;
}

export default function BulkUploadCard({ remaining, onAddFromFile }) {
  const [loading, setLoading] = useState(false);
  const [bulkStats, setBulkStats] = useState({
    rfcs_detectados: 0,
    validos: 0,
    invalidos: 0,
  });
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  const handleFileInternal = async (file) => {
    if (!file) return;
    const ext = file.name.toLowerCase().split(".").pop();
    if (!["csv", "xlsx", "xls"].includes(ext)) {
      setError("Formato no soportado. Usa CSV o Excel (.xlsx / .xls).");
      return;
    }

    setLoading(true);
    setError("");
    try {
      let rows = [];

      if (ext === "csv") {
        /** ------------ CSV ------------ */
        const text = await file.text();
        const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
        if (!lines.length) throw new Error("Archivo vacío");

        const headerLine = lines[0];
        const headerCols = headerLine.split(",").map((h) => h.trim());

        // ⬇️ Mapa de índices por header
        const idxMap = validateHeaders(headerCols);

        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          const cols = line.split(",").map((c) => c.trim());

          const rfc = cols[idxMap["RFC"]] || "";
          if (!rfc) continue;

          const razon_social =
            idxMap["RAZÓN SOCIAL"] != null
              ? cols[idxMap["RAZÓN SOCIAL"]] || ""
              : "";

          rows.push({ rfc, razon_social });
        }
      } else {
        /** ------------ Excel ------------ */
        const data = await file.arrayBuffer();
        const wb = XLSX.read(data, { type: "array" });
        const sheetName = wb.SheetNames[0];
        const sheet = wb.Sheets[sheetName];
        const json = XLSX.utils.sheet_to_json(sheet, { header: 1 });

        if (!json.length) throw new Error("Archivo vacío");

        const headers = json[0].map((h) => String(h || "").trim());
        const idxMap = validateHeaders(headers);

        for (let i = 1; i < json.length; i++) {
          const row = json[i];
          if (!row || !row.length) continue;

          const rfcCell = row[idxMap["RFC"]];
          const rfc = rfcCell != null ? String(rfcCell).trim() : "";
          if (!rfc) continue;

          const razonCell =
            idxMap["RAZÓN SOCIAL"] != null ? row[idxMap["RAZÓN SOCIAL"]] : "";
          const razon_social =
            razonCell != null ? String(razonCell).trim() : "";

          rows.push({ rfc, razon_social });
        }
      }

      const rfcs_detectados = rows.length;
      const validos = rows.filter((r) => RFC_RE.test(cleanRFC(r.rfc))).length;
      const invalidos = rfcs_detectados - validos;

      setBulkStats({ rfcs_detectados, validos, invalidos });

      if (onAddFromFile && rows.length) {
        onAddFromFile(rows);
      }
    } catch (e) {
      setError(e.message || "Error al procesar archivo.");
      setBulkStats({ rfcs_detectados: 0, validos: 0, invalidos: 0 });
    } finally {
      setLoading(false);
    }
  };

  const onFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) handleFileInternal(file);
    e.target.value = "";
  };

  const onDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) handleFileInternal(file);
  };

  const onDragOver = (e) => {
    e.preventDefault();
  };

  const progressWidth = loading
    ? "72%"
    : bulkStats.rfcs_detectados
    ? "100%"
    : "0%";

  return (
    <div className="ax-card rf-bulk">
      <div className="ax-card-title">📥 Carga masiva desde archivo</div>
      <p className="ax-meta">
        Sube tu archivo CSV o Excel con tus RFCs. El sistema detectará duplicados
        y errores automáticamente. Solo los RFCs <strong>activos</strong> cuentan
        para el plan.
      </p>

      <div className="rf-dropzone" onDrop={onDrop} onDragOver={onDragOver}>
        <div className="rf-drop-dashed">
          <div className="rf-drop-text">Arrastra y suelta tu archivo aquí</div>
          <button
            type="button"
            className="ax-btn ax-btn--ghost"
            onClick={() => fileInputRef.current?.click()}
          >
            Seleccionar archivo
          </button>
          <input
            type="file"
            ref={fileInputRef}
            style={{ display: "none" }}
            accept=".csv,.xlsx,.xls"
            onChange={onFileChange}
          />
          <div className="rf-drop-note">
            Formatos: .csv, .xlsx · Máx 20 MB · La única columna obligatoria es{" "}
            <strong>RFC</strong>. Si incluyes “Razón Social”, “Fecha Inicio” o
            “Fecha Baja”, también las leeremos.
          </div>
        </div>
      </div>

      <div className="rf-progress">
        <div>
          {loading
            ? "Procesando archivo…"
            : bulkStats.rfcs_detectados
            ? "Archivo procesado. Los RFCs fueron agregados al preview superior."
            : "Pendiente de archivo."}
        </div>
        <div className="rf-progressbar">
          <div
            className="rf-progressbar-fill"
            style={{ width: progressWidth }}
          />
        </div>
      </div>

      <div className="rf-statgrid">
        <div className="rf-statcard">
          <div className="rf-stat-label">RFCs detectados</div>
          <div className="rf-stat-value">{bulkStats.rfcs_detectados}</div>
        </div>
        <div className="rf-statcard">
          <div className="rf-stat-label">Válidos (formato)</div>
          <div className="rf-stat-value">{bulkStats.validos}</div>
        </div>
        <div className="rf-statcard">
          <div className="rf-stat-label">Inválidos</div>
          <div className="rf-stat-value rf-danger">
            {bulkStats.invalidos}
          </div>
        </div>
        <div className="rf-statcard">
          <div className="rf-stat-label">Disponibles restantes</div>
          <div className="rf-stat-value">{remaining}</div>
        </div>
      </div>

      {error && (
        <div className="ax-error" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}
    </div>
  );
}
