# QuOLab Nexus Motor — servidor cuántico
import json
import os
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request
from threading import BoundedSemaphore, Lock

from starlette.concurrency import run_in_threadpool
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import uvicorn

from quolab_execution_sandbox import execute_isolated, is_safe, sandbox_runtime_status

LIBS = {}
try:
    import qiskit
    LIBS["qiskit"] = qiskit.__version__
except Exception:
    pass
for module_name, display_name in (("qiskit_aer", "qiskit-aer"), ("cirq", "cirq"),
                                  ("pennylane", "pennylane"), ("qutip", "qutip"),
                                  ("numpy", "numpy"), ("scipy", "scipy"),
                                  ("sympy", "sympy"), ("matplotlib", "matplotlib")):
    try:
        module = __import__(module_name)
        LIBS[display_name] = getattr(module, "__version__", "ok")
    except Exception:
        pass

MAX_REQUEST_BYTES = 24 * 1024
MAX_CODE_BYTES = 20 * 1024
MAX_CONCURRENT_EXECUTIONS = 2
MAX_USER_EXECUTIONS_PER_MINUTE = 30
_user_rate_lock = Lock()
_user_rate_buckets = {}
_execution_slots = BoundedSemaphore(MAX_CONCURRENT_EXECUTIONS)

def execute_code(code: str):
    return execute_isolated(code)

def health_response():
    runtime = sandbox_runtime_status()
    identity_ready = bool(
        os.environ.get("SUPABASE_URL", "").strip()
        and (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY", "")).strip()
    )
    return {
        "status": "ok" if runtime["ready"] and identity_ready else "degraded",
        "engine": "QuOLab Nexus",
        "libs": list(LIBS.keys()),
        "versions": LIBS,
        "identity": {
            "provider": "supabase-auth",
            "configured": identity_ready,
            "requires_signed_in_active_user": True,
            "requires_oauth_execute_permission": True
        },
        "sandbox": {
            **runtime,
            "policy": "fail-closed; no unsandboxed fallback",
            "max_code_bytes": MAX_CODE_BYTES,
            "max_concurrent_executions": MAX_CONCURRENT_EXECUTIONS
        }
    }

app = FastAPI(title="QuOLab Nexus Motor", version="2.1.0")
ALLOWED_ORIGINS = [
    origin.strip() for origin in os.environ.get(
        "QUOLAB_ALLOWED_ORIGINS",
        "https://laffitacamargof-create.github.io,https://quantum-computing-open-lab.vercel.app,http://localhost:8000,http://localhost:7860"
    ).split(",") if origin.strip()
]
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS,
                   allow_methods=["GET", "POST", "OPTIONS"],
                   allow_headers=["Content-Type", "Authorization", "X-QuOLab-Request-Id"])

def _bearer_token(request: Request):
    value = request.headers.get("authorization", "")
    if not value.startswith("Bearer "):
        return ""
    return value[7:].strip()


def _user_is_valid(payload):
    return isinstance(payload, dict) and bool(payload.get("id")) and payload.get("is_anonymous") is False


def _profile_is_active(payload):
    return isinstance(payload, list) and len(payload) == 1 and isinstance(payload[0], dict) and payload[0].get("account_status") == "active"


def _verify_supabase_user(token):
    """Validate the bearer against Supabase Auth and the user's active profile."""
    base = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    api_key = (os.environ.get("SUPABASE_PUBLISHABLE_KEY") or os.environ.get("SUPABASE_ANON_KEY") or "").strip()
    if not base or not api_key:
        return None, 503, "runtime_auth_not_configured"
    headers = {"apikey": api_key, "Authorization": "Bearer " + token, "Accept": "application/json"}
    auth_request = urllib.request.Request(base + "/auth/v1/user", headers=headers, method="GET")
    try:
        with urllib.request.urlopen(auth_request, timeout=6) as response:
            user = json.loads(response.read(65536).decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            return None, 401, "invalid_user_session"
        return None, 503, "identity_provider_unavailable"
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError):
        return None, 503, "identity_provider_unavailable"
    if not _user_is_valid(user):
        return None, 401, "signed_in_user_required"

    user_id = str(user["id"])
    query = urllib.parse.urlencode({"select": "account_status", "user_id": "eq." + user_id})
    profile_request = urllib.request.Request(base + "/rest/v1/nexus_user_profiles?" + query, headers=headers, method="GET")
    try:
        with urllib.request.urlopen(profile_request, timeout=6) as response:
            profile = json.loads(response.read(65536).decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 401:
            return None, 401, "invalid_user_session"
        if exc.code == 403:
            return None, 403, "profile_access_denied"
        return None, 503, "identity_provider_unavailable"
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError):
        return None, 503, "identity_provider_unavailable"
    if not _profile_is_active(profile):
        return None, 403, "account_not_active"

    permission_request = urllib.request.Request(
        base + "/rest/v1/rpc/nexus_oauth_client_has_permission",
        data=json.dumps({"p_permission": "execute"}).encode("utf-8"),
        headers={**headers, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(permission_request, timeout=6) as response:
            execute_allowed = json.loads(response.read(65536).decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 401:
            return None, 401, "invalid_user_session"
        if exc.code == 403:
            return None, 403, "execute_permission_denied"
        return None, 503, "identity_provider_unavailable"
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, json.JSONDecodeError):
        return None, 503, "identity_provider_unavailable"
    if execute_allowed is not True:
        return None, 403, "execute_permission_required"
    return user_id, 200, "ok"


def _within_user_runtime_limit(user_id):
    now = time.monotonic()
    with _user_rate_lock:
        bucket = _user_rate_buckets.get(user_id)
        if bucket is None or now - bucket[0] >= 60:
            _user_rate_buckets[user_id] = (now, 1)
            if len(_user_rate_buckets) > 2000:
                for key, value in list(_user_rate_buckets.items()):
                    if now - value[0] >= 120:
                        _user_rate_buckets.pop(key, None)
            return True
        if bucket[1] >= MAX_USER_EXECUTIONS_PER_MINUTE:
            return False
        _user_rate_buckets[user_id] = (bucket[0], bucket[1] + 1)
        return True


@app.middleware("http")
async def limit_request_size(request: Request, call_next):
    if request.url.path in {"/run", "/run/predict"}:
        token = _bearer_token(request)
        if not token:
            return JSONResponse({"success": False, "error": "bearer_token_required"}, status_code=401)
        user_id, auth_status, auth_error = await run_in_threadpool(_verify_supabase_user, token)
        if auth_status != 200:
            return JSONResponse({"success": False, "error": auth_error}, status_code=auth_status)
        if not _within_user_runtime_limit(user_id):
            return JSONResponse({"success": False, "error": "runtime_rate_limit_exceeded", "retry_after_seconds": 60}, status_code=429, headers={"Retry-After": "60"})
        request.state.user_id = user_id
        raw_length = request.headers.get("content-length")
        if raw_length:
            try:
                if int(raw_length) > MAX_REQUEST_BYTES:
                    return JSONResponse({"success": False, "output": "Solicitud demasiado grande."}, status_code=413)
            except ValueError:
                return JSONResponse({"success": False, "output": "Content-Length inválido."}, status_code=400)
    return await call_next(request)

def _extract_code(body):
    if not isinstance(body, dict):
        return None
    code = body.get("code")
    if isinstance(code, str):
        return code
    data = body.get("data")
    if isinstance(data, list) and data and isinstance(data[0], str):
        return data[0]
    return None

async def _run_code(request: Request):
    chunks = []
    received = 0
    try:
        async for chunk in request.stream():
            received += len(chunk)
            if received > MAX_REQUEST_BYTES:
                return JSONResponse({"success": False, "output": "Solicitud demasiado grande."}, status_code=413)
            chunks.append(chunk)
        body = json.loads(b"".join(chunks).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        return JSONResponse({"success": False, "output": "JSON inválido."}, status_code=400)
    except Exception:
        return JSONResponse({"success": False, "output": "No se pudo leer la solicitud."}, status_code=400)
    code = _extract_code(body)
    if code is None:
        return JSONResponse({"success": False, "output": "Se requiere code o data[0] como texto."}, status_code=400)
    if len(code.encode("utf-8")) > MAX_CODE_BYTES:
        return JSONResponse({"success": False, "output": "Código demasiado largo (máximo 20 KB)."}, status_code=413)
    safe, message = is_safe(code)
    if not safe:
        return JSONResponse({"success": False, "output": message}, status_code=400)
    if not _execution_slots.acquire(blocking=False):
        return JSONResponse({"success": False, "output": "Servidor ocupado; inténtalo de nuevo."}, status_code=429)
    try:
        return JSONResponse(await run_in_threadpool(execute_code, code))
    finally:
        _execution_slots.release()

@app.get("/")
async def root():
    return health_response()

@app.get("/health")
async def health_get():
    status = health_response()
    return JSONResponse(status, status_code=200 if status["status"] == "ok" else 503)

@app.post("/health")
async def health_post():
    status = health_response()
    return JSONResponse(status, status_code=200 if status["status"] == "ok" else 503)

@app.get("/health/predict")
async def health_predict_get():
    status = health_response()
    return JSONResponse({"data": [status]}, status_code=200 if status["status"] == "ok" else 503)

@app.post("/health/predict")
async def health_predict_post():
    status = health_response()
    return JSONResponse({"data": [status]}, status_code=200 if status["status"] == "ok" else 503)

@app.post("/run")
async def run_post(request: Request):
    return await _run_code(request)

@app.post("/run/predict")
async def run_predict_post(request: Request):
    result = await _run_code(request)
    payload = json.loads(result.body.decode("utf-8"))
    if result.status_code != 200:
        return JSONResponse({"data": [payload]}, status_code=result.status_code)
    return JSONResponse({"data": [payload]})

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "7860")))
