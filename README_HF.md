---
title: QuOLab Nexus Quantum Motor
emoji: ⚛
colorFrom: blue
colorTo: cyan
sdk: docker
app_port: 7860
pinned: true
short_description: Motor Qiskit + Cirq + QuTiP + PennyLane para QuOLab Nexus
---

# ⚛ QuOLab Nexus Quantum Motor

Motor de ejecución cuántica para [QuOLab Nexus — Quantum Computing Open Lab](https://laffitacamargof-create.github.io/quantum-computing-open-lab)

Creado por **Franci Laffita Camargo** — Estudiante de Física Nuclear, Cuba.

## Despliegue

Usar **Docker SDK + CPU Basic** (o hardware CPU compatible). No seleccionar ZeroGPU: Hugging Face reserva ZeroGPU para Spaces Gradio y rechaza la configuración Docker. La imagen necesita Bubblewrap y soporte de user namespaces; si el host no permite crear namespaces, `/health` informa `degraded` y la ejecución permanece bloqueada.

## Librerías incluidas

| Librería | Versión | Uso |
|---|---|---|
| Qiskit | 1.2.4 | Circuitos cuánticos |
| Qiskit-Aer | 0.15.0 | Simulador con shots reales |
| Cirq Core | 1.4.1 | Circuitos Google-style |
| PennyLane | 0.40.0 | Quantum ML |
| QuTiP | 5.0.4 | Sistemas cuánticos abiertos |
| NumPy | 1.26.4 | Matemáticas numéricas |
| SciPy | 1.14.1 | Métodos científicos |
| SymPy | 1.13.3 | Álgebra simbólica |
| Matplotlib | 3.9.2 | Gráficas |

## Seguridad y configuración

El Dockerfile del runtime de este proyecto incluye `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` como valores públicos de configuración para QCOL2. Ambos pueden sobrescribirse desde la configuración del host. La publishable key no es una service-role key; nunca se debe introducir una service-role/secret key en la imagen ni en el cliente.

Los endpoints `/run` y `/run/predict` exigen `Authorization: Bearer <access_token>` de un usuario Supabase autenticado y activo. El runtime valida el token contra Supabase Auth y comprueba `nexus_user_profiles.account_status = active` antes de ejecutar. Las sesiones anónimas se rechazan. El límite local es 30 ejecuciones por usuario/minuto; el gateway MCP mantiene además sus propios límites.

Los endpoints `/health` y `/health/predict` solo informan del estado del sandbox y de la configuración de identidad; devuelven estado no saludable si falta cualquiera de los dos.

## API para el ecosistema QuOLab Nexus

**Ejecutar código Python/Qiskit:**
```
POST /run/predict
Content-Type: application/json
{"data": ["from qiskit import QuantumCircuit\nqc = QuantumCircuit(2)\nqc.h(0)\nprint(qc.draw())"]}
```

**Health check:**
```
POST /health/predict
{"data": [""]}
```

**Respuesta:**
```json
{
  "data": [{
    "success": true,
    "output": "     ┌───┐\nq_0: ┤ H ├\n     └───┘",
    "bloch": {"probabilities": {"0": 0.5, "1": 0.5}},
    "time": 0.12,
    "libs": {"qiskit": "1.0.2", "qiskit-aer": "ok", "cirq": "1.3.0"}
  }]
}
```
