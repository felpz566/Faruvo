# Fav Lunar-4.0 — treinamento e inferência próprios

Este diretório contém o pipeline de fine-tuning LoRA, a API compatível com OpenAI e a configuração de deploy no Modal.

## Arquitetura

- Vercel hospeda o Faruvo e sua API intermediária.
- Supabase armazena usuários, conversas, datasets e metadados.
- Modal executa a inferência do Fav Lunar em GPU sob demanda.
- Modal Volume guarda o adaptador LoRA treinado.

O Modal escala o contêiner para zero quando fica ocioso. A primeira chamada após a pausa pode demorar por causa do cold start e carregamento do modelo. GPU e armazenamento podem gerar custos; confira os limites e créditos do workspace antes de publicar.

## 1. Exportar o dataset

Na página AI Training, aprove as respostas e use Exportar Dataset. O script aceita JSON exportado atualmente e JSONL com os campos prompt e expectedAnswer.

## 2. Treinar

Use Python 3.10 ou 3.11 e uma GPU NVIDIA:

    pip install -r requirements.txt
    python train.py --dataset ./faruvo-dataset.json --epochs 3

O adaptador será salvo em ./artifacts/fav-lunar-4.0. O treinamento atual é LoRA supervisionado sobre Qwen2.5-0.5B-Instruct; não é treinamento do zero.

## 3. Preparar o Modal

Instale e autentique o CLI no ambiente de onde fará o deploy:

    pip install modal
    python -m modal setup

Crie no Modal um Secret chamado fav-lunar-api, contendo a variável FAV_LUNAR_API_KEY com uma chave longa e aleatória. Não coloque essa chave no GitHub ou no código.

A configuração modal_app.py cria/usa o Volume fav-lunar-models e publica a API FastAPI com GPU T4. O adaptador treinado precisa existir antes de a API responder a conversas.

## 4. Enviar os pesos e publicar

Na raiz do repositório, depois de treinar o modelo:

    modal volume create fav-lunar-models
    modal volume put fav-lunar-models ./training/fav-lunar/artifacts/fav-lunar-4.0 /fav-lunar-4.0
    modal deploy training/fav-lunar/modal_app.py

Se o Volume já existir, ignore a mensagem de que ele já existe e continue com o envio. O caminho final dentro do contêiner deve conter /models/fav-lunar-4.0/adapter_config.json.

Após o deploy, o Modal exibirá a URL pública do endpoint. Teste GET https://SUA-URL/health e POST https://SUA-URL/v1/chat/completions.

O endpoint exige Authorization: Bearer SUA_CHAVE.

## 5. Conectar o Faruvo

Configure na Vercel:

- FAV_LUNAR_API_URL: URL pública do Modal terminando em /v1.
- FAV_LUNAR_API_KEY: exatamente a mesma chave criada no Secret do Modal.
- FAV_LUNAR_MODEL: fav-lunar-4.0 (opcional).

Depois, faça redeploy do Faruvo. O chat não usa fallback silencioso para APInex.

## Observações

- O endpoint só gera respostas depois que o adaptador LoRA for treinado e enviado ao Volume.
- O primeiro pedido pode levar mais tempo: Modal precisa iniciar a GPU, carregar tokenizer e pesos.
- O streaming da API atual envia fragmentos depois de gerar a resposta completa; ainda não é streaming token a token.
- Não envie dados privados, credenciais ou informações pessoais no dataset.
