# Faruvo

Base inicial do Faruvo, construída com Next.js, React e TypeScript.

## Desenvolvimento

```bash
npm install
npm run dev
```

## Live Activity

O módulo `src/types/activity.ts` define o contrato dos eventos de atividade. O componente `LiveActivity` apresenta eventos recebidos em tempo real, e `src/lib/activity-stream.ts` contém o cliente SSE preparado para receber eventos de uma tarefa.

Formato esperado de cada mensagem SSE:

```json
{
  "taskId": "task_123",
  "event": {
    "id": "event_123",
    "type": "editing",
    "message": "Modificando arquivo",
    "detail": "Atualizando o componente de navegação.",
    "target": "src/components/Header.tsx",
    "status": "running",
    "timestamp": 1793380800000
  }
}
```

A página inicial contém uma demonstração local da interface. Ela não representa execução real de um agente: a integração com o backend, ferramentas e modelos será feita na próxima etapa.
