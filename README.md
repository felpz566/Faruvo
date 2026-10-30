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
