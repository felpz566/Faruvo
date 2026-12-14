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


## Faruvo Studio

O Faruvo Studio é integrado ao modo Faruvo Code e usa Vercel Sandbox para executar projetos em microVMs Firecracker isoladas. O SDK usado é `@vercel/sandbox`; em produção, a autenticação do Sandbox utiliza o OIDC do próprio deployment Vercel. Em desenvolvimento local, vincule o repositório com a Vercel e execute `vercel env pull` para obter um token OIDC temporário.

O workspace mantém um índice persistente por conta e diretórios separados por projeto dentro do Sandbox. O acesso às rotas exige uma sessão Google válida. Caminhos de arquivos são validados e comandos são expostos por uma lista fechada; não há execução de shell arbitrário pela API.

### Suporte inicial

- **Web/Node.js:** npm install, testes, build e preview na porta 3000.
- **Python:** instalação de dependências via `requirements.txt`, execução de scripts, testes `unittest`, verificação de sintaxe/bytecode e pacote ZIP do código-fonte.
- **Android/Windows:** o projeto pode ser estruturado, mas APK/EXE ainda não são compilados. Android SDK, Gradle, .NET e toolchains nativas precisam de imagens e configuração próprias.

Um build só é marcado como concluído quando o comando retorna exit code zero. O ZIP disponibilizado nesta fase contém o código-fonte, não um binário de produção.

### Persistência e banco de dados

Nesta primeira etapa, os metadados e arquivos do Studio ficam no armazenamento persistente do Vercel Sandbox. A integração relacional com o Supabase existente (projeto `rqqebqmscfkvnlrtidso`) ainda não foi ativada: o projeto não possui URL/chave de servidor Supabase nas variáveis da Vercel e a conexão de gerenciamento do banco apresentou timeout durante a inspeção. Não exponha uma chave `service_role`/secret no navegador; a integração precisa ser feita no servidor com credenciais secretas e políticas adequadas.


## APInex model provider

Configure the Vercel environment variable **`APINEX_API_KEY`** (server-side only; do not use the `NEXT_PUBLIC_` prefix). Faruvo reads the authenticated catalog from `GET https://api.apinex.bond/v1/models` and routes selected models to `POST https://api.apinex.bond/v1/chat/completions`. The model dropdown uses the live catalog, so new models appear without hardcoding their IDs. OpenRouter remains available as the automatic fallback option.


## Faruvo Game Studio (MCP)

A rota `/studio` adiciona um agente de desenvolvimento de jogos conectado a servidores MCP compatíveis com **Streamable HTTP**. Na interface, informe a URL do endpoint MCP do Rustudio e, se o servidor exigir, um token Bearer. O Faruvo inicializa a sessão, consulta `tools/list` e permite ao modelo OpenRouter chamar as ferramentas descobertas por `tools/call`.

A rota `POST /api/studio-agent` exige uma sessão Google e usa `OPEN_ROUTER_TOKEN` somente no servidor. A conexão MCP é iniciada pelo navegador para que o Faruvo hospedado consiga alcançar um Rustudio que esteja acessível ao dispositivo do usuário. Portanto, o servidor MCP precisa permitir CORS para a origem do Faruvo. Para conectar um Studio que roda em outro computador/rede, publique o endpoint por HTTPS usando o método de túnel/rede recomendado pelo Rustudio; `localhost` no celular aponta para o próprio celular, não para o PC. Não exponha endpoints MCP sem autenticação: as ferramentas podem alterar o projeto Roblox.
