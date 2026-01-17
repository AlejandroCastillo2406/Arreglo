import time
import json
import psutil
import requests
import cpuinfo
import os
from datetime import datetime

# =========================
# CONFIGURACIÓN
# =========================
API_URL = "http://143.198.138.35:8001/api/v1/conciliacion/realizar-conciliacion-automatica-todos"
API_KEY = "ON90cYC_fMbKcN2h7RQM0We_W8jVDHuPl_5vgYKVZ2U"

process = psutil.Process(os.getpid())
#scp root@143.198.138.35:/root/Raukeit/axfiis-backend/axfiis-backend/metricas_conciliacion_20260112_234311.json

# =========================
# FUNCIÓN PARA CAPTURAR MÉTRICAS
# =========================
def capturar_estado():
    return {
        "timestamp": datetime.utcnow().isoformat(),
        "cpu_porcentaje": psutil.cpu_percent(interval=None),
        "carga_cpu": os.getloadavg(),
        "ram_usada_mb": round(psutil.virtual_memory().used / 1024 / 1024, 2),
        "ram_disponible_mb": round(psutil.virtual_memory().available / 1024 / 1024, 2),
        "ram_proceso_mb": round(process.memory_info().rss / 1024 / 1024, 2),
        "hilos_activos": process.num_threads(),
        "archivos_abiertos": process.num_fds() if hasattr(process, "num_fds") else None,
        "cambios_contexto": process.num_ctx_switches()._asdict()
    }

# =========================
# EJECUCIÓN PRINCIPAL
# =========================
def main():
    metricas = {
        "sistema": {
            "cpu_info": cpuinfo.get_cpu_info(),
            "nucleos_cpu": psutil.cpu_count(logical=True),
            "ram_total_mb": round(psutil.virtual_memory().total / 1024 / 1024, 2)
        },
        "ejecucion": {
            "inicio": capturar_estado(),
            "tenants": [],
            "snapshots": []
        }
    }

    headers = {"X-Internal-API-Key": API_KEY}

    inicio = time.monotonic()
    response = requests.post(API_URL, headers=headers)
    duracion_total = time.monotonic() - inicio

    metricas["ejecucion"]["snapshots"].append(capturar_estado())

    if response.status_code != 200:
        metricas["error"] = response.text
        print("❌ Error al ejecutar conciliación")
        return

    data = response.json()

    for r in data["resultados"]:
        metricas["ejecucion"]["tenants"].append({
            "tenant_id": r["tenant_id"],
            "rfcs_procesados": r["rfcs_procesados"],
            "coincidencias": r["coincidencias"],
            "estado": r["estado"],
            "historial_id": r["historial_id"]
        })
        metricas["ejecucion"]["snapshots"].append(capturar_estado())

    metricas["ejecucion"]["resumen"] = {
        "tiempo_total_seg": round(duracion_total, 2),
        "total_tenants": data["total_tenants"],
        "tiempo_promedio_por_tenant": round(
            duracion_total / max(1, data["total_tenants"]), 2
        ),
        "rfcs_totales": sum(t["rfcs_procesados"] for t in metricas["ejecucion"]["tenants"]),
        "rfcs_por_segundo": round(
            sum(t["rfcs_procesados"] for t in metricas["ejecucion"]["tenants"]) / duracion_total, 2
        )
    }

    nombre_archivo = f"metricas_conciliacion_{datetime.now().strftime('%Y%m%d_%H%M%S')}.json"
    with open(nombre_archivo, "w") as f:
        json.dump(metricas, f, indent=2)

    print("\n📊 RESUMEN DE MÉTRICAS")
    print(json.dumps(metricas["ejecucion"]["resumen"], indent=2))
    print(f"\n📁 Archivo generado: {nombre_archivo}")

if __name__ == "__main__":
    main()
