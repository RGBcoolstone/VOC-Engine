# VOC-Engine free GPU worker (prototype scaffold)

This worker is designed to run inside a temporary Google Colab or Kaggle GPU
session. It does not rent a GPU, create a paid resource, download model weights,
or generate placeholder audio.

## Current behaviour

- `GET /health` reports worker readiness.
- `POST /v1/generate` validates the VOC generation contract and bearer token.
- Generation deliberately returns HTTP 503 until a licensed model adapter is
  installed and tested. It does not accept fake jobs.

## Run locally (CPU is sufficient for the API smoke test)

Python 3.11 is recommended.

```bash
cd worker/free-gpu
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate
pip install -r requirements.txt
```

Set a random token in your shell (do not commit it):

PowerShell:
```powershell
$env:VOC_WORKER_TOKEN = "replace-with-a-long-random-secret"
uvicorn app:app --host 0.0.0.0 --port 8000
```

Linux:
```bash
export VOC_WORKER_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
uvicorn app:app --host 0.0.0.0 --port 8000
```

Check `http://127.0.0.1:8000/health`.

## Free hosted GPU session

1. Open a Colab or Kaggle notebook and select an available free GPU runtime.
2. Clone the VOC-Engine repository in that session.
3. Install only `worker/free-gpu/requirements.txt`.
4. Set `VOC_WORKER_TOKEN` as a private notebook secret/environment variable. The Supabase Edge Function sends its `VOC_GENERATION_WORKER_TOKEN` value as the matching bearer token.
5. Start Uvicorn with the route `/v1/generate` and expose that route through a temporary HTTPS tunnel. Configure the complete URL ending in `/v1/generate`.
6. Put the HTTPS worker URL and the same token into Supabase Edge Function
   secrets named `VOC_GENERATION_WORKER_URL` and `VOC_GENERATION_WORKER_TOKEN`.
7. Test health and authenticated dispatch. Free notebook runtimes are
   temporary and may disconnect; never treat them as production availability.

Do not paste secrets into notebook output, source control, chat, or logs. Do not
use an untrusted public tunnel for real user audio. Only test with audio you
have permission to process.

## Model adapter gate

Before enabling generation, choose a model whose code, weights, and intended
hosted/SaaS use are properly licensed. The adapter must accept the reviewed
melody as actual conditioning, produce instrumental WAV, and pass melody
retention, vocal-leakage, duration, clipping, and file-integrity tests.
