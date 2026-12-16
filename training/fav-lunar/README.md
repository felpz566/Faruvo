# Fav Lunar-4.0 — treinamento e inferência próprios

Este diretório contém um pipeline executável de fine-tuning LoRA e uma API compatível com OpenAI. Depois de treinado e hospedado, o Faruvo conversa diretamente com esse servidor, sem usar a APInex para inferência do Fav Lunar.

## O que significa independente

- O Fav Lunar terá seu próprio adaptador de pesos treinados e um endpoint de inferência dedicado.
- O ponto de partida é `Qwen/Qwen2.5-0.5B-Instruct`, um modelo aberto. Portanto, não é um LLM treinado do zero; é um modelo derivado, com fine-tuning próprio. Confira a licença do modelo-base antes de redistribuir.
- O treinamento exige GPU NVIDIA com memória suficiente. A página AI Training no navegador não executa treinamento de pesos; ela organiza e aprova exemplos.
- O servidor precisa ficar hospedado em uma máquina com GPU ou provedor de inferência compatível. A Vercel continua hospedando o Faruvo, não os pesos do LLM.

## 1. Exportar o dataset

Na página AI Training, aprove as respostas e use Exportar Dataset. O script aceita o JSON exportado atualmente e também JSONL com `prompt` e `expectedAnswer`.

## 2. Treinar

Use Python 3.10 ou 3.11 e uma GPU NVIDIA. No diretório deste projeto:

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python train.py --dataset ./faruvo-dataset.json --epochs 3
```

No Windows, ative o ambiente com `.venv\\Scripts\\activate`. O artefato LoRA será salvo em `./artifacts/fav-lunar-4.0`.

Comece com um dataset pequeno e revise a qualidade. Mais exemplos não garantem melhor modelo; remova duplicatas, respostas incorretas e dados privados.

## 3. Subir a API

Copie o adaptador treinado para o servidor e execute:

```bash
export FAV_LUNAR_ADAPTER_PATH=./artifacts/fav-lunar-4.0
export FAV_LUNAR_API_KEY='gere-uma-chave-forte'
uvicorn server:app --host 0.0.0.0 --port 8000
```

Teste `GET /health` e `POST /v1/chat/completions`. O servidor implementa streaming SSE e respostas JSON no formato OpenAI.

## 4. Conectar o Faruvo

Configure as variáveis de ambiente no projeto Vercel:

- `FAV_LUNAR_API_URL`: URL base pública do servidor, terminando em `/v1` (ex.: `https://seu-host.example/v1`).
- `FAV_LUNAR_API_KEY`: mesma chave configurada no servidor.
- `FAV_LUNAR_MODEL`: `fav-lunar-4.0` (opcional).

Depois de configurar, selecione Fav Lunar-4.0 no chat. Se o servidor não estiver configurado ou estiver offline, o Faruvo exibirá erro; não haverá fallback silencioso para APInex.

## Limitações

- O treinamento atual é LoRA supervisionado, não pré-treinamento do zero.
- O adaptador depende dos pesos-base Qwen2.5-0.5B-Instruct e da licença correspondente.
- O servidor de exemplo carrega o modelo na inicialização e gera a resposta completa antes de emitir os fragmentos SSE; para produção, use batching, limites de concorrência, observabilidade e streaming real de tokens.
- Não envie dados pessoais, credenciais ou informações confidenciais no dataset.
