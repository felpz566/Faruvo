# Faruvo Training Worker

This is the first training engine for Faruvo: a deliberately small, dense byte-level Transformer trained from random initialization with PyTorch. It is a learning/experimentation baseline, not a competitive general-purpose assistant and not yet a vision/video model.

## Run

```bash
docker build -t faruvo-training-worker .
docker run --rm -p 8080:8080 \
  -e SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
  -e SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVER_ONLY_KEY \
  -e TRAINING_WORKER_TOKEN=YOUR_LONG_RANDOM_TOKEN \
  faruvo-training-worker
```

For GPU training, deploy on a machine/container with an NVIDIA GPU, compatible NVIDIA driver, and a CUDA-enabled PyTorch build. The default dependency is CPU-capable; choose a CUDA PyTorch wheel matching the host before deploying a GPU worker.

## Environment

- `SUPABASE_URL`: project URL.
- `SUPABASE_SERVICE_ROLE_KEY`: server-side secret only. Never put it in a `NEXT_PUBLIC_*` variable.
- `TRAINING_WORKER_TOKEN`: shared secret used by Faruvo's server to dispatch jobs.

## Current scope

- Trains a tiny GPT-style causal language model from random initialization.
- Uses UTF-8 bytes as a simple 256-token vocabulary (not a production tokenizer).
- Saves a checkpoint after each epoch in the private Supabase bucket.
- Writes loss, steps, processed/dataset tokens, throughput, and active/total parameter counts to Postgres.
- This is text-only. Image and video understanding are inference capabilities and require separate vision/video encoders or multimodal model training; this baseline does not create those capabilities.
- For this dense model, active parameters equal total parameters on each token. A difference requires a sparse Mixture-of-Experts architecture.

The API accepts training examples shaped as `{ "prompt": "...", "expectedAnswer": "...", "category": "..." }`.
