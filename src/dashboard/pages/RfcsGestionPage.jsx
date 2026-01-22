import {
  useState,
} from "react";
import "../styles/main-dashboard.css";
import "../styles/rfcgestion.css";
import TusRfcsView from "../pages/RFCSView";
import UploadView from "../pages/AddRFCView";
import ArchivadosView from "../pages/ArchivadosView";

export default function RfcsGestionPage() {
  const [tab, setTab] = useState("tus");

  return (
    <>
      {/* Header */}
      <div className="ax-card ax-card--row ax-card--flush">
        <div>
          <h2 className="ax-page-title">RFCs y gestión</h2>
          <p className="ax-subtitle">
            Consulta, agrega o administra tus RFCs y alertas en un solo lugar.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="ax-tabs">
        <button
          className={`ax-tab ${tab === "tus" ? "is-active" : ""}`}
          onClick={() => setTab("tus")}
        >
          Tus RFCs
        </button>
        <button
          className={`ax-tab ${tab === "cargar" ? "is-active" : ""}`}
          onClick={() => setTab("cargar")}
        >
          Cargar nuevos
        </button>
        <button
          className={`ax-tab ${tab === "archivados" ? "is-active" : ""}`}
          onClick={() => setTab("archivados")}
        >
          Archivados
        </button>
      </div>

      {tab === "tus" ? (
        <TusRfcsView setTab={setTab} />
      ) : tab === "archivados" ? (
        <ArchivadosView />
      ) : (
        <UploadView />
      )}
    </>
  );
}







