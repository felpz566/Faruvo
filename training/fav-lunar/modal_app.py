"""Deploy Fav Lunar-4.0 inference API on Modal.

Run from the Faruvo repository root:
    modal deploy training/fav-lunar/modal_app.py

The trained LoRA adapter must be uploaded to the named Modal Volume first.
"""
import sys
import modal

APP_NAME = "fav-lunar-4-0"
VOLUME_NAME = "fav-lunar-models"
MODEL_MOUNT = "/models"
ADAPTER_PATH = f"{MODEL_MOUNT}/fav-lunar-4.0"

app = modal.App(APP_NAME)
model_volume = modal.Volume.from_name(VOLUME_NAME, create_if_missing=True)

image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install(
        "torch>=2.5.1",
        "transformers>=4.49.0",
        "peft>=0.14.0",
        "accelerate>=1.2.0",
        "fastapi>=0.115.6",
        "uvicorn[standard]>=0.34.0",
        "safetensors>=0.4.5",
    )
    .add_local_file("training/fav-lunar/server.py", remote_path="/root/fav_lunar_server.py")
)


@app.function(
    image=image,
    gpu="T4",
    volumes={MODEL_MOUNT: model_volume},
    secrets=[modal.Secret.from_name("fav-lunar-api")],
    env={"FAV_LUNAR_ADAPTER_PATH": ADAPTER_PATH},
    timeout=900,
    startup_timeout=900,
    max_containers=1,
    scaledown_window=120,
)
@modal.asgi_app()
def serve():
    import importlib.util

    spec = importlib.util.spec_from_file_location("fav_lunar_server", "/root/fav_lunar_server.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module.app
