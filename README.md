# QuOLab Nexus

QuOLab Nexus is an open quantum-computing ecosystem connecting visual quantum tools, scientific execution, AI agents, connectors and external MCP clients.

## Universal API architecture

The canonical integration gateway is the Supabase Edge Function `quolab-nexus-mcp` in the QCOL2 project. It exposes MCP JSON-RPC and REST compatibility routes, validates signed-in user sessions, and applies per-OAuth-client permissions.

The companion `quolab-nexus-ai` Edge Function provides authenticated model routing across Gemini, Groq, DeepSeek, OpenRouter and configured OpenAI-compatible providers.

The Python quantum runtime is in `app.py` and `quolab_execution_sandbox.py`. It provides Qiskit, Cirq, PennyLane, QuTiP and scientific Python execution through a fail-closed Bubblewrap sandbox.

## Architecture documentation

- [Universal API and deployment status](docs/UNIVERSAL_API.md)
- [Hugging Face Docker runtime guide](README_HF.md)
- [Python runtime](app.py)
- [Execution sandbox](quolab_execution_sandbox.py)

## Security

Execution endpoints require a signed-in, active Supabase user token. The runtime validates the token against Supabase Auth and checks the user's active profile before executing. Anonymous sessions are rejected. The sandbox must be available; there is no unsandboxed fallback.

Never commit API keys, Supabase service-role keys, runtime tokens or provider secrets. Configure them only in the hosting platform's secret settings.

## Current implementation status

The Supabase MCP gateway is deployed and declares 50 tools. The AI gateway is deployed with provider cooldown/failover improvements and signed-in-user enforcement.

The Python runtime source has independent Supabase identity validation and readiness checks, but those changes still require deployment to a Docker host with Bubblewrap namespace support. The MCP runtime tools require `QUOLAB_RUNTIME_URL` to point to that host. See the deployment checklist in [docs/UNIVERSAL_API.md](docs/UNIVERSAL_API.md).

## Tests

Python runtime regression tests are in `tests/`. GitHub Actions runs syntax checks and the unit suite on runtime changes.
