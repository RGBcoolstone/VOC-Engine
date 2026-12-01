"""VOC-Engine free-GPU worker scaffold.

Runs in a Colab/Kaggle session. No model is bundled or downloaded.
Generation deliberately returns 503 until a licensed, tested model adapter
is installed. This prevents fake jobs or placeholder audio being accepted.
"""
from __future__ import annotations

import hmac
import os
import secrets
from typing import Any

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="VOC-Engine Free GPU Worker", version="0.1.0")
WORKER_TOKEN = os.getenv("VOC_WORKER_TOKEN", "")


class GenerateRequest(BaseModel):
    contract_version: str
    generation_id: str
    user_id: str
    project_id: str
    note_events: list[dict[str, Any]] = Field(min_length=1, max_length=2000)
    genre: str | None = None
    mood: str | None = None
    tempo_bpm: int | None = Field(default=None, ge=30, le=300)
    output_format: str = "wav"
    instrumental_only: bool = True
    vocals: bool = False
    lyrics: bool = False
    preserve_reviewed_lead_melody: bool = True


def require_worker_token(authorization: str | None) -> None:
    if not WORKER_TOKEN:
        raise HTTPException(status_code=503, detail="WORKER_TOKEN_NOT_CONFIGURED")
    expected = f"Bearer {WORKER_TOKEN}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="UNAUTHORIZED")


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "voc-free-gpu-worker",
        "model_loaded": False,
        "generation_enabled": False,
        "gpu": os.getenv("CUDA_VISIBLE_DEVICES", "runtime-dependent"),
    }


@app.post("/v1/generate")
def generate(
    request: GenerateRequest,
    authorization: str | None = Header(default=None),
) -> dict[str, str]:
    require_worker_token(authorization)

    if request.contract_version != "voc-generation-worker-v1":
        raise HTTPException(status_code=400, detail="UNSUPPORTED_CONTRACT_VERSION")
    if request.output_format != "wav":
        raise HTTPException(status_code=400, detail="UNSUPPORTED_OUTPUT_FORMAT")
    if not request.instrumental_only or request.vocals or request.lyrics:
        raise HTTPException(status_code=400, detail="INSTRUMENTAL_ONLY_REQUIRED")
    if not request.preserve_reviewed_lead_melody:
        raise HTTPException(status_code=400, detail="MELODY_PRESERVATION_REQUIRED")

    # Intentionally fail closed until a model adapter has passed acceptance tests.
    raise HTTPException(
        status_code=503,
        detail="MODEL_ADAPTER_NOT_INSTALLED: no generation job was accepted",
    )
