import os
import time
import uuid
import threading
from pathlib import Path
from typing import Literal

import torch
from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from peft import AutoPeftModelForCausalLM
from transformers import AutoTokenizer

ADAPTER_PATH = os.getenv("FAV_LUNAR_ADAPTER_PATH", "./artifacts/fav-lunar-4.0")
API_KEY = os.getenv("FAV_LUNAR_API_KEY", "")
app = FastAPI(title="Fav Lunar-4.0 Inference API", version="1.1.0")
tokenizer = None
model = None
_model_lock = threading.Lock()


class Message(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    model: str = "fav-lunar-4.0"
    messages: list[Message]
    max_tokens: int = 1024
    temperature: float = 0.7
    stream: bool = False


def authorize(authorization: str | None):
    if not API_KEY:
        raise HTTPException(status_code=503, detail="API authentication is not configured")
    if authorization != f"Bearer {API_KEY}":
        raise HTTPException(status_code=401, detail="Invalid API key")


def load_model():
    global tokenizer, model
    if model is not None and tokenizer is not None:
        return
    with _model_lock:
        if model is not None and tokenizer is not None:
            return
        adapter = Path(ADAPTER_PATH)
        if not adapter.is_dir() or not (adapter / "adapter_config.json").is_file():
            raise HTTPException(status_code=503, detail=f"Fav Lunar ainda não foi treinado ou enviado. Esperado adaptador em {ADAPTER_PATH}")
        try:
            tokenizer = AutoTokenizer.from_pretrained(str(adapter), trust_remote_code=True)
            model = AutoPeftModelForCausalLM.from_pretrained(
                str(adapter),
                torch_dtype=torch.bfloat16 if torch.cuda.is_available() and torch.cuda.is_bf16_supported() else (torch.float16 if torch.cuda.is_available() else torch.float32),
                device_map="auto" if torch.cuda.is_available() else None,
                trust_remote_code=True,
            ).eval()
        except Exception:
            tokenizer = None
            model = None
            raise


def generate(messages: list[Message], max_tokens: int, temperature: float):
    load_model()
    prompt = tokenizer.apply_chat_template([message.model_dump() for message in messages], tokenize=False, add_generation_prompt=True)
    inputs = tokenizer(prompt, return_tensors="pt")
    device = next(model.parameters()).device
    inputs = {key: value.to(device) for key, value in inputs.items()}
    with torch.inference_mode():
        output = model.generate(
            **inputs,
            max_new_tokens=max(1, min(max_tokens, 4096)),
            do_sample=temperature > 0,
            temperature=max(0.01, temperature),
            pad_token_id=tokenizer.eos_token_id,
        )
    new_tokens = output[0][inputs["input_ids"].shape[1]:]
    return tokenizer.decode(new_tokens, skip_special_tokens=True).strip()


@app.get("/health")
def health():
    adapter_ready = (Path(ADAPTER_PATH) / "adapter_config.json").is_file()
    return {"status": "ok", "model": "fav-lunar-4.0", "adapter_ready": adapter_ready, "model_loaded": model is not None}


@app.post("/v1/chat/completions")
def chat_completions(body: ChatRequest, authorization: str | None = Header(default=None)):
    authorize(authorization)
    if not body.messages:
        raise HTTPException(status_code=400, detail="messages cannot be empty")
    answer = generate(body.messages, body.max_tokens, body.temperature)
    completion_id = "chatcmpl-" + uuid.uuid4().hex
    if not body.stream:
        return {
            "id": completion_id, "object": "chat.completion", "created": int(time.time()),
            "model": "fav-lunar-4.0",
            "choices": [{"index": 0, "message": {"role": "assistant", "content": answer}, "finish_reason": "stop"}],
        }

    def events():
        import json
        for start in range(0, len(answer), 24):
            payload = {
                "id": completion_id, "object": "chat.completion.chunk", "created": int(time.time()),
                "model": "fav-lunar-4.0",
                "choices": [{"index": 0, "delta": {"content": answer[start:start + 24]}, "finish_reason": None}],
            }
            yield "data: " + json.dumps(payload, ensure_ascii=False) + "\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(events(), media_type="text/event-stream")
