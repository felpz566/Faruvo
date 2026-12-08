# Faruvo

Base inicial do Faruvo, construída com Next.js, React e TypeScript.

## Desenvolvimento local

1. Copie `.env.example` para `.env.local`.
2. Preencha `OPEN_ROUTER_TOKEN` com sua chave da OpenRouter.
3. Execute:

```bash
npm install
npm run dev
```

A chave é usada somente na rota de servidor `/api/chat`; nunca coloque esse segredo em variáveis `NEXT_PUBLIC_*` ou no código do navegador.

## Roteamento de modelos

O backend classifica a solicitação usando as últimas mensagens do usuário:

- **Escrita e perguntas comuns:** OpenRouter Auto Router (`openrouter/auto`), que escolhe um modelo de acordo com a tarefa.
- **Programação:** consulta o catálogo da OpenRouter na categoria `programming`, ordenado pelo índice de inteligência disponível no catálogo; o resultado técnico é enviado ao Auto Router para a resposta final.
- **Raciocínio:** consulta o catálogo ordenado pelo índice de inteligência; a análise é enviada ao Auto Router para a resposta final.

O catálogo é armazenado em cache por cinco minutos. Se a consulta ao catálogo falhar, o backend usa `openrouter/auto` como fallback.

## Live Activity e streaming

A rota `POST /api/chat` usa Server-Sent Events para enviar:
- eventos de atividade (classificação, etapa especializada e resposta final);
- fragmentos de texto da resposta final;
- conclusão ou erro da tarefa.

O contrato dos eventos está em `src/types/activity.ts` e `src/types/chat.ts`. O componente `LiveActivity` apresenta as atividades recebidas no chat.

As atividades representam etapas reais da execução do backend. O raciocínio interno privado dos modelos não é exposto.

## Variáveis de ambiente

- `OPEN_ROUTER_TOKEN` — obrigatória; chave API da OpenRouter.
- `NEXT_PUBLIC_APP_URL` — opcional; URL pública enviada no cabeçalho de identificação da OpenRouter.

## AI Training e treinamento do modelo

A página `/training` mantém o Dataset aprovado e permite iniciar sessões de treinamento reais. A infraestrutura é separada:

- Supabase Postgres: sessões e métricas.
- Supabase Storage: datasets e checkpoints privados.
- `training-worker/`: worker Python/PyTorch que treina um Transformer pequeno a partir de pesos aleatórios.
- Next.js: autentica administradores, cria sessões e consulta o progresso.

Antes de usar:
1. Execute `supabase/training-schema.sql` no SQL Editor do projeto Supabase escolhido.
2. Configure no servidor `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`.
3. Faça deploy do container em `training-worker/` e configure `TRAINING_WORKER_URL` e `TRAINING_WORKER_TOKEN` no ambiente do Next.js.
4. Configure os mesmos `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` e `TRAINING_WORKER_TOKEN` no worker.

O primeiro modelo é um experimento textual pequeno, com tokenizer de bytes. Não é o modelo multimodal final e não aprende a analisar imagens/vídeos por conta própria. O chat usa modelos de visão para imagens e amostras de frames com timestamps para vídeos; a análise de áudio ainda não está incluída. Em um Transformer denso, parâmetros ativos por token e parâmetros totais são iguais.
