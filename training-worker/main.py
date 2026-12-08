import io
import json
import os
import threading
import time
import uuid
from typing import Any

import requests
import torch
import torch.nn as nn
from fastapi import BackgroundTasks, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
WORKER_TOKEN = os.environ.get("TRAINING_WORKER_TOKEN", "")
DATASET_BUCKET = "faruvo-training-datasets"
CHECKPOINT_BUCKET = "faruvo-training-checkpoints"
RUNNING: set[str] = set()
LOCK = threading.Lock()

app = FastAPI(title="Faruvo Training Worker", version="0.1.0")


class StartJob(BaseModel):
    job_id: str = Field(min_length=36, max_length=36)


def require_config():
    if not SUPABASE_URL or not SUPABASE_SERVICE_ROLE_KEY or not WORKER_TOKEN:
        raise RuntimeError("Worker environment is incomplete.")


def sb_headers(extra: dict[str, str] | None = None) -> dict[str, str]:
    result = {
        "apikey": SUPABASE_SERVICE_ROLE_KEY,
        "Authorization": f"Bearer {SUPABASE_SERVICE_ROLE_KEY}",
    }
    if extra:
        result.update(extra)
    return result


def rest_get(path: str):
    response = requests.get(f"{SUPABASE_URL}/rest/v1/{path}", headers=sb_headers(), timeout=30)
    response.raise_for_status()
    return response.json()


def update_job(job_id: str, values: dict[str, Any]):
    response = requests.patch(
        f"{SUPABASE_URL}/rest/v1/training_jobs?id=eq.{job_id}",
        headers=sb_headers({"Content-Type": "application/json", "Prefer": "return=minimal"}),
        json=values,
        timeout=30,
    )
    response.raise_for_status()


def update_model(model_id: str | None, values: dict[str, Any]):
    if not model_id:
        return
    response = requests.patch(
        f"{SUPABASE_URL}/rest/v1/faruvo_models?id=eq.{model_id}",
        headers=sb_headers({"Content-Type": "application/json", "Prefer": "return=minimal"}),
        json=values,
        timeout=30,
    )
    response.raise_for_status()


def add_metric(job_id: str, values: dict[str, Any]):
    response = requests.post(
        f"{SUPABASE_URL}/rest/v1/training_metrics",
        headers=sb_headers({"Content-Type": "application/json", "Prefer": "return=minimal"}),
        json={"job_id": job_id, **values},
        timeout=30,
    )
    response.raise_for_status()


def download_dataset(path: str) -> list[dict[str, Any]]:
    response = requests.get(
        f"{SUPABASE_URL}/storage/v1/object/{DATASET_BUCKET}/{path}",
        headers=sb_headers(),
        timeout=60,
    )
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, list) or not data:
        raise ValueError("The dataset is empty or has an invalid format.")
    return data


def download_checkpoint(path: str, device: torch.device):
    response = requests.get(
        f"{SUPABASE_URL}/storage/v1/object/{CHECKPOINT_BUCKET}/{path}",
        headers=sb_headers(),
        timeout=180,
    )
    if response.status_code == 404:
        return None
    response.raise_for_status()
    return torch.load(io.BytesIO(response.content), map_location=device, weights_only=False)


def upload_checkpoint(job_id: str, epoch: int, model: nn.Module, optimizer: torch.optim.Optimizer, config: dict[str, Any], parameters: int):
    buffer = io.BytesIO()
    torch.save(
        {"model": model.state_dict(), "optimizer": optimizer.state_dict(), "epoch": epoch, "job_id": job_id, "config": config, "tokenizer": {"type": "utf8-byte", "vocab_size": 256}, "total_parameters": parameters},
        buffer,
    )
    buffer.seek(0)
    path = f"{job_id}/epoch-{epoch}.pt"
    response = requests.post(
        f"{SUPABASE_URL}/storage/v1/object/{CHECKPOINT_BUCKET}/{path}",
        headers=sb_headers({
            "Content-Type": "application/octet-stream",
            "x-upsert": "true",
        }),
        data=buffer.getvalue(),
        timeout=180,
    )
    response.raise_for_status()
    return path


class ByteTokenizer:
    vocab_size = 256

    @staticmethod
    def encode(text: str) -> list[int]:
        return list(text.encode("utf-8", errors="replace"))

    @staticmethod
    def decode(tokens: list[int]) -> str:
        return bytes(max(0, min(255, token)) for token in tokens).decode("utf-8", errors="replace")


class TinyGPT(nn.Module):
    def __init__(self, context: int, width: int, layers: int, heads: int):
        super().__init__()
        self.context = context
        self.token_embedding = nn.Embedding(256, width)
        self.position_embedding = nn.Embedding(context, width)
        layer = nn.TransformerEncoderLayer(
            d_model=width,
            nhead=heads,
            dim_feedforward=width * 4,
            batch_first=True,
            norm_first=True,
            activation="gelu",
        )
        self.blocks = nn.TransformerEncoder(layer, num_layers=layers)
        self.norm = nn.LayerNorm(width)
        self.lm_head = nn.Linear(width, 256, bias=False)
        self.lm_head.weight = self.token_embedding.weight

    def forward(self, tokens: torch.Tensor):
        _, length = tokens.shape
        positions = torch.arange(length, device=tokens.device)
        x = self.token_embedding(tokens) + self.position_embedding(positions)[None, :, :]
        mask = torch.triu(torch.ones(length, length, device=tokens.device, dtype=torch.bool), diagonal=1)
        x = self.blocks(x, mask=mask)
        return self.lm_head(self.norm(x))


def build_sequences(examples: list[dict[str, Any]], context: int):
    corpus: list[int] = []
    for item in examples:
        prompt = str(item.get("prompt", "")).strip()
        answer = str(item.get("expectedAnswer") or "").strip()
        category = str(item.get("category") or "Geral").strip()
        text = f"Categoria: {category}\nPergunta: {prompt}\nResposta: {answer}\n\n"
        corpus.extend(ByteTokenizer.encode(text))
    if len(corpus) < context + 2:
        raise ValueError(f"Dataset muito pequeno: são necessários pelo menos {context + 2} bytes.")
    return torch.tensor(corpus, dtype=torch.long)


def train_job(job_id: str):
    try:
        require_config()
        rows = rest_get(f"training_jobs?select=*&id=eq.{job_id}&limit=1")
        if not rows:
            raise ValueError("Training job not found.")
        job = rows[0]
        model_id = job.get("model_id")
        if job.get("status") in ("completed", "cancelled"):
            return

        update_job(job_id, {"status": "running", "started_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
        examples = download_dataset(job["dataset_path"])
        config = job.get("config") or {}
        context = int(config.get("context_length", 128))
        epochs = int(config.get("epochs", 2))
        batch_size = int(config.get("batch_size", 8))
        width = int(config.get("d_model", 128))
        layers = int(config.get("layers", 2))
        heads = int(config.get("heads", 4))
        if context not in range(64, 513) or width % heads != 0:
            raise ValueError("Invalid model configuration.")

        tokens = build_sequences(examples, context)
        total_tokens = int(tokens.numel())
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model = TinyGPT(context, width, layers, heads).to(device)
        optimizer = torch.optim.AdamW(model.parameters(), lr=3e-4)
        previous_checkpoint = job.get("model_id") and rest_get(f"faruvo_models?select=latest_checkpoint_path&id=eq.{job['model_id']}&limit=1")
        if previous_checkpoint and previous_checkpoint[0].get("latest_checkpoint_path"):
            saved = download_checkpoint(previous_checkpoint[0]["latest_checkpoint_path"], device)
            if saved:
                model.load_state_dict(saved["model"])
                if "optimizer" in saved:
                    optimizer.load_state_dict(saved["optimizer"])
        parameters = sum(parameter.numel() for parameter in model.parameters() if parameter.requires_grad)
        update_model(model_id, {"total_parameters": parameters, "active_parameters": parameters, "dataset_tokens": total_tokens, "status": "training", "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
        # Bound each session so a large browser dataset cannot accidentally run for days.
        steps_per_epoch = min(200, max(1, (total_tokens - context - 1) // (batch_size * context)))
        total_steps = steps_per_epoch * epochs
        processed = 0
        step = 0
        started = time.perf_counter()
        latest_loss = 0.0
        latest_checkpoint_path = job.get("checkpoint_path")

        for epoch in range(1, epochs + 1):
            model.train()
            for _ in range(steps_per_epoch):
                offsets = torch.randint(0, total_tokens - context - 1, (batch_size,))
                x = torch.stack([tokens[offset:offset + context] for offset in offsets]).to(device)
                y = torch.stack([tokens[offset + 1:offset + context + 1] for offset in offsets]).to(device)
                logits = model(x)
                loss = nn.functional.cross_entropy(logits.reshape(-1, 256), y.reshape(-1))
                optimizer.zero_grad(set_to_none=True)
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()

                step += 1
                processed += batch_size * context
                latest_loss = float(loss.detach().cpu())
                elapsed = max(0.001, time.perf_counter() - started)
                progress = min(1.0, step / total_steps)
                metric = {
                    "step": step,
                    "epoch": epoch,
                    "loss": latest_loss,
                    "tokens_processed": processed,
                    "dataset_tokens_total": total_tokens,
                    "tokens_per_second": processed / elapsed,
                    "active_parameters": parameters,
                    "total_parameters": parameters,
                    "progress": progress,
                    "device": str(device),
                }
                if step == 1 or step % 5 == 0 or step == total_steps:
                    add_metric(job_id, metric)
                    update_job(job_id, {"metrics": metric})

            checkpoint_path = upload_checkpoint(job_id, epoch, model, optimizer, config, parameters)
            latest_checkpoint_path = checkpoint_path
            update_job(job_id, {"checkpoint_path": checkpoint_path})
            update_model(model_id, {"latest_checkpoint_path": checkpoint_path, "processed_tokens": processed, "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})

        final_metrics = {
            "step": step,
            "epoch": epochs,
            "loss": latest_loss,
            "tokens_processed": processed,
            "dataset_tokens_total": total_tokens,
            "tokens_per_second": processed / max(0.001, time.perf_counter() - started),
            "active_parameters": parameters,
            "total_parameters": parameters,
            "progress": 1.0,
            "device": str(device),
        }
        update_model(model_id, {"total_parameters": parameters, "active_parameters": parameters, "dataset_tokens": total_tokens, "processed_tokens": processed, "status": "ready", "latest_checkpoint_path": latest_checkpoint_path, "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
        update_job(job_id, {
            "status": "completed",
            "metrics": final_metrics,
            "completed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        })
    except Exception as exc:
        try:
            if "model_id" in locals():
                update_model(model_id, {"status": "development", "updated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())})
            update_job(job_id, {
                "status": "failed",
                "error_message": str(exc)[:1000],
                "completed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            })
        except Exception:
            pass
    finally:
        with LOCK:
            RUNNING.discard(job_id)


@app.get("/health")
def health():
    return {"ok": True, "cuda": torch.cuda.is_available(), "device": "cuda" if torch.cuda.is_available() else "cpu"}


@app.post("/jobs", status_code=202)
def start_job(body: StartJob, background: BackgroundTasks, authorization: str | None = Header(default=None)):
    require_config()
    if authorization != f"Bearer {WORKER_TOKEN}":
        raise HTTPException(status_code=401, detail="Unauthorized")
    try:
        uuid.UUID(body.job_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid job id")
    with LOCK:
        if body.job_id in RUNNING:
            return {"accepted": True, "job_id": body.job_id, "already_running": True}
        RUNNING.add(body.job_id)
    background.add_task(train_job, body.job_id)
    return {"accepted": True, "job_id": body.job_id}


@app.get("/health/ready")
def ready():
    try:
        require_config()
        return {"ready": True}
    except RuntimeError:
        raise HTTPException(status_code=503, detail="Worker configuration incomplete")
