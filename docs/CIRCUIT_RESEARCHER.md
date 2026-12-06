# Quantum Circuit Researcher

Quantum Circuit Researcher is a standalone, ideal-state inspection module integrated with QuOLab Nexus.

## Entry points

- The QuOLab Nexus home menu opens the standalone researcher.
- Quantum Open Lab exposes **RESEARCH** in its circuit toolbar.
- Each visual circuit cell in Quantum Notebook exposes **Research**.

The shell owns the iframe route. Open Lab and Notebook send a normalized circuit payload to the shell; the shell accepts the request only from those two registered module iframes and forwards it to the researcher.

## Circuit payload

The researcher accepts:

```js
{
  n: 2,
  init: ["0", "0"],
  gates: [
    { g: "H", t: [0] },
    { g: "CX", c: [0], t: [1] }
  ]
}
```

Gate indices use the editor's qubit numbering. Controlled operations use `c` for controls and `t` for targets. Rotation parameters are transferred as radians.

## Theoretical gates

Both editor adapters expand QuOLab theoretical-gate definitions through the installed theoretical-gate engine's `flatten` API before sending them to the researcher. The selected gate version and parameter values are used. If a flattened primitive is not supported by the researcher, the circuit is rejected with an explicit error rather than silently approximated.

Composite visual blocks that do not expose a primitive decomposition are not yet supported.

## Simulation semantics

- Ideal, noiseless, unitary state evolution.
- Measurements are ignored by the researcher and surfaced as a warning; it does not simulate measurement collapse or classical feed-forward.
- Single-qubit Bloch vectors are computed from reduced density matrices, so entangled qubits are correctly shown as mixed reduced states when appropriate.
- Current core limit: 8 qubits. The source circuit is never truncated or modified; circuits above the limit are rejected with an explanation.

## Validation

Run:

```sh
node circuit-researcher.core.test.cjs
node tests/circuit-researcher.integration.test.cjs
```

The core suite checks state vectors, Bell/GHZ entanglement, gate ordering, multi-qubit gates, rotations, layer scheduling, operator/state agreement and invalid inputs. The integration suite checks shell routing, iframe origin/source validation, both editor entry points, theoretical-gate expansion, build handshake and inline-script syntax.


## Return & Save

The researcher toolbar includes **Return & Save**. It pauses playback, captures the analyzed circuit, current step, total steps, playback speed and save timestamp, then returns to the exact calling tool. Notebook sessions are attached to the originating circuit cell and saved with the notebook; Open Lab sessions are stored in local session history. The shell also keeps a capped local history of the last 50 sessions. The return bridge accepts messages only from the registered researcher iframe and sends the result only to the originating editor iframe.

## Paste source code

The researcher has a **Paste / Import Code** panel with automatic framework detection for Qiskit, Cirq, PennyLane and Amazon Braket. It translates recognized straight-line circuit declarations and gate calls into the researcher's normalized gate model, then runs the existing ideal-state simulator.

- Execution profile: **Founder CPU**, local browser CPU only. Routing is disabled; the import path does not call QNexusAi, external models, connectors or cloud execution services.
- The source text is not passed to `eval`, Python, Pyodide or a remote interpreter. A restricted parser reads supported circuit-building statements, numeric constants and angle expressions only. Arbitrary statements and control flow are rejected.
- Common one-qubit gates, controlled gates, swaps and rotations are mapped when the underlying researcher supports them. Measurements are reported as warnings and do not model collapse or classical feed-forward.
- Framework-specific features outside the supported straight-line subset (custom gates, arbitrary functions/loops, dynamic control flow, unsupported observables, noise models, backend execution and unsupported gate families) are rejected or not interpreted. The original source is not modified.
- The existing eight-qubit simulation limit still applies.


## General unitary operators and parameterized imports

The state-vector engine accepts a supplied unitary matrix on an ordered list of target qubits using a normalized gate such as:

```js
{ g: "UNITARY", t: [0, 1], matrix: [[/* 4 complex entries per row */]] }
```

Matrix entries may be real numbers, `[real, imaginary]` pairs, or `{re, im}` objects. The matrix dimension must be exactly `2^k × 2^k` for `k` target qubits and must pass a numerical unitarity check. A built-in `QFT` operation generates the corresponding Fourier unitary for the selected target wires. This allows custom rotations, compiled/composite gates and other unitary transforms to be represented without adding a hard-coded gate name.

The safe importers recognize custom matrix operations in Qiskit (`qc.unitary` / `UnitaryGate`), Cirq (`MatrixGate`), PennyLane (`QubitUnitary`) and Amazon Braket (`unitary`), plus Qiskit `qc.append(QFT(k), range(k))`. It can expand simple parameterized circuit functions with numeric arguments and safe mathematical expressions such as `np.hypot` and `np.arctan2`. The supplied double-quantum-dot example is covered by the integration regression test.

This is not an unrestricted Python interpreter. Dynamic loops, arbitrary functions, external objects and runtime-generated matrices are not executed. Custom matrices must be supplied as literal data or through the normalized circuit API. The ideal state-vector simulator remains limited to eight qubits; matrix dimension and computational cost grow exponentially.
