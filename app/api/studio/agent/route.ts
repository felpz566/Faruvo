import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import { createStudioProject, createSourceArtifact, deleteProjectFile, findStudioProject, getWorkspace, listProjectFiles, renameProjectFile, runProjectCommand, runPythonScript, safeProjectPath, startProjectPreview, updateStudioProject, writeProjectFiles } from "@/lib/studio/engine";
import type { StudioProject } from "@/lib/studio/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const agentWindows = new Map<string, { count: number; resetAt: number }>();
function isAgentRateLimited(email: string) {
  const now = Date.now();
  const current = agentWindows.get(email);
  if (!current || current.resetAt <= now) { agentWindows.set(email, { count: 1, resetAt: now + 60_000 }); return false; }
  current.count += 1;
  return current.count > 5;
}

type ToolCall = { id: string; function: { name: string; arguments: string } };
type ModelMessage = { role: string; content?: string | null; tool_calls?: ToolCall[]; tool_call_id?: string; name?: string };

const tools = [
  { type: "function", function: { name: "create_project", description: "Cria um novo workspace isolado para o projeto.", parameters: { type: "object", properties: { name: { type: "string" }, kind: { type: "string", enum: ["web", "python", "android", "windows", "library", "other"] } }, required: ["name", "kind"], additionalProperties: false } } },
  { type: "function", function: { name: "list_files", description: "Lista os arquivos existentes no projeto.", parameters: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"], additionalProperties: false } } },
  { type: "function", function: { name: "read_file", description: "Lê o conteúdo de um arquivo do projeto.", parameters: { type: "object", properties: { project_id: { type: "string" }, path: { type: "string" } }, required: ["project_id", "path"], additionalProperties: false } } },
  { type: "function", function: { name: "write_files", description: "Cria ou substitui vários arquivos do projeto.", parameters: { type: "object", properties: { project_id: { type: "string" }, files: { type: "array", items: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"], additionalProperties: false }, minItems: 1, maxItems: 80 } }, required: ["project_id", "files"], additionalProperties: false } } },
  { type: "function", function: { name: "delete_file", description: "Exclui um arquivo do projeto.", parameters: { type: "object", properties: { project_id: { type: "string" }, path: { type: "string" } }, required: ["project_id", "path"], additionalProperties: false } } },
  { type: "function", function: { name: "rename_file", description: "Renomeia ou move um arquivo dentro do projeto.", parameters: { type: "object", properties: { project_id: { type: "string" }, path: { type: "string" }, new_path: { type: "string" } }, required: ["project_id", "path", "new_path"], additionalProperties: false } } },
  { type: "function", function: { name: "run_project_command", description: "Executa uma tarefa permitida dentro do sandbox: instalar dependências, testar, compilar web/Node ou verificar sintaxe Python.", parameters: { type: "object", properties: { project_id: { type: "string" }, command: { type: "string", enum: ["install", "test", "build", "python-check", "python-install", "python-test"] } }, required: ["project_id", "command"], additionalProperties: false } } },
  { type: "function", function: { name: "run_python_script", description: "Executa um script .py no ambiente isolado do projeto.", parameters: { type: "object", properties: { project_id: { type: "string" }, path: { type: "string" } }, required: ["project_id", "path"], additionalProperties: false } } },
  { type: "function", function: { name: "start_preview", description: "Inicia o servidor web do projeto e retorna uma URL de preview real.", parameters: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"], additionalProperties: false } } },
  { type: "function", function: { name: "build_project", description: "Executa o build real e cria um ZIP do código-fonte somente se o build terminar com exit code zero.", parameters: { type: "object", properties: { project_id: { type: "string" } }, required: ["project_id"], additionalProperties: false } } },
] as const;

function parseArgs(raw: string) {
  const value = JSON.parse(raw) as Record<string, unknown>;
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Argumentos inválidos.");
  return value;
}

export async function POST(request: NextRequest) {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return Response.json({ error: "Entre na sua conta para usar o Faruvo Studio." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return Response.json({ error: "Origem não permitida." }, { status: 403 });
  if (isAgentRateLimited(email)) return Response.json({ error: "Limite temporário do agente atingido. Aguarde um minuto." }, { status: 429, headers: { "Retry-After": "60" } });
  if (Number(request.headers.get("content-length") || 0) > 32_000) return Response.json({ error: "Solicitação muito grande." }, { status: 413 });

  const token = process.env.OPEN_ROUTER_TOKEN;
  if (!token) return Response.json({ error: "O provedor de IA não está configurado." }, { status: 503 });

  let body: { prompt?: unknown; projectId?: unknown };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: "Solicitação inválida." }, { status: 400 }); }
  if (typeof body.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 12_000) {
    return Response.json({ error: "Descreva o que deseja construir (máximo de 12.000 caracteres)." }, { status: 400 });
  }

  try {
    const sandbox = await getWorkspace(email);
    let currentProject: StudioProject | null = null;
    if (typeof body.projectId === "string" && body.projectId) {
      currentProject = (await findStudioProject(sandbox, body.projectId)).project;
    }

    const system = [
      "Você é o agente de engenharia do Faruvo Studio. Construa o projeto usando as ferramentas disponíveis; não responda apenas com trechos de código.",
      "Primeiro identifique a plataforma e a tecnologia adequada. Crie um projeto se ainda não existir. Depois escreva arquivos completos e coerentes entre si.",
      "Nunca alegue que instalou, testou, compilou ou iniciou um preview sem chamar a ferramenta correspondente e verificar o resultado.",
      "Para projetos web, prefira uma estrutura mínima Vite + React + TypeScript quando o pedido não exigir outro framework. Inclua package.json, index.html, src/main.tsx e src/App.tsx quando aplicável.",
      "Instale dependências antes dos testes e do build. Se um comando falhar, leia os logs, corrija os arquivos e tente novamente no máximo duas vezes.",
      "Use nomes de arquivos relativos ao projeto, sem caminhos absolutos ou '..'. Não inclua node_modules, .next ou segredos.",
      "O ambiente atual oferece Node.js e Python. Android SDK, Gradle, .NET, Windows EXE e toolchains nativas ainda não estão instalados; não declare APK/EXE compilado. Se solicitado, prepare o código-fonte e informe a limitação de toolchain.",
      "Não execute comandos arbitrários. Use somente as operações das ferramentas.",
      "Ao terminar, resuma os arquivos criados, comandos executados, testes/builds reais e links de preview/artefatos que as ferramentas retornaram.",
      currentProject ? "Projeto atual: " + currentProject.id + " (" + currentProject.name + "). Continue nele; não crie outro sem necessidade." : "Ainda não há projeto selecionado. Crie um projeto usando create_project.",
    ].join("\n");

    const messages: ModelMessage[] = [
      { role: "system", content: system },
      { role: "user", content: body.prompt.trim() },
    ];
    const toolResults: Array<Record<string, unknown>> = [];
    let finalText = "";
    let projectId = currentProject?.id || "";
    let previewUrl = "";
    let artifact: { name: string; path: string; size: number } | null = null;
    let buildStatus: string | null = null;

    for (let step = 0; step < 12; step++) {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://faruvo-omega.vercel.app", "X-Title": "Faruvo Studio" },
        body: JSON.stringify({ model: "openrouter/auto", messages, tools, tool_choice: "auto", parallel_tool_calls: false, temperature: 0.25, max_tokens: 5000 }),
        signal: request.signal,
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error("OpenRouter não conseguiu executar o agente: " + detail.slice(0, 500));
      }
      const payload = await response.json() as { choices?: Array<{ message?: { content?: string | null; tool_calls?: ToolCall[] }; finish_reason?: string }> };
      const message = payload.choices?.[0]?.message;
      if (!message) throw new Error("O modelo retornou uma resposta vazia.");
      messages.push({ role: "assistant", content: message.content || "", ...(message.tool_calls ? { tool_calls: message.tool_calls } : {}) });
      if (!message.tool_calls?.length) {
        finalText = message.content || "A execução foi concluída.";
        break;
      }

      for (const call of message.tool_calls) {
        const args = parseArgs(call.function.arguments);
        let result: unknown;
        const requestedId = typeof args.project_id === "string" ? args.project_id : projectId;
        switch (call.function.name) {
          case "create_project": {
            if (projectId) throw new Error("Já existe um projeto selecionado nesta execução.");
            const kind = ["web", "python", "android", "windows", "library", "other"].includes(String(args.kind)) ? args.kind as StudioProject["kind"] : "other";
            const project = await createStudioProject(sandbox, String(args.name || "Novo projeto"), kind);
            projectId = project.id;
            result = project;
            break;
          }
          case "list_files": {
            if (!projectId || requestedId !== projectId) throw new Error("Projeto não autorizado.");
            result = await listProjectFiles(sandbox, projectId);
            break;
          }
          case "read_file": {
            if (!projectId || requestedId !== projectId || typeof args.path !== "string") throw new Error("Arquivo ou projeto inválido.");
            const file = await sandbox.readFileToBuffer({ path: safeProjectPath(projectId, args.path) });
            result = file ? { path: args.path, content: file.toString("utf8").slice(0, 120_000) } : { error: "Arquivo não encontrado." };
            break;
          }
          case "write_files": {
            if (!projectId || requestedId !== projectId || !Array.isArray(args.files)) throw new Error("Arquivos ou projeto inválidos.");
            result = await writeProjectFiles(sandbox, projectId, args.files as Array<{ path: string; content: string }>);
            break;
          }
          case "delete_file": {
            if (!projectId || requestedId !== projectId || typeof args.path !== "string") throw new Error("Arquivo ou projeto inválido.");
            result = await deleteProjectFile(sandbox, projectId, args.path);
            break;
          }
          case "rename_file": {
            if (!projectId || requestedId !== projectId || typeof args.path !== "string" || typeof args.new_path !== "string") throw new Error("Informe o arquivo atual e o novo caminho.");
            result = await renameProjectFile(sandbox, projectId, args.path, args.new_path);
            break;
          }
          case "run_project_command": {
            if (!projectId || requestedId !== projectId) throw new Error("Projeto não autorizado.");
            const command = args.command;
            if (command !== "install" && command !== "test" && command !== "build" && command !== "python-check" && command !== "python-install" && command !== "python-test") throw new Error("Comando não permitido.");
            const run = await runProjectCommand(sandbox, projectId, command);
            result = { exitCode: run.exitCode, success: run.exitCode === 0, log: run.log };
            break;
          }
          case "run_python_script": {
            if (!projectId || requestedId !== projectId || typeof args.path !== "string") throw new Error("Script ou projeto inválido.");
            const run = await runPythonScript(sandbox, projectId, args.path);
            result = { exitCode: run.exitCode, success: run.exitCode === 0, log: run.log };
            break;
          }
          case "start_preview": {
            if (!projectId || requestedId !== projectId) throw new Error("Projeto não autorizado.");
            previewUrl = await startProjectPreview(sandbox, projectId);
            const project = (await findStudioProject(sandbox, projectId)).project;
            project.previewUrl = previewUrl; project.updatedAt = Date.now(); await updateStudioProject(sandbox, project);
            result = { previewUrl };
            break;
          }
          case "build_project": {
            if (!projectId || requestedId !== projectId) throw new Error("Projeto não autorizado.");
            const project = (await findStudioProject(sandbox, projectId)).project;
            if (project.kind === "android" || project.kind === "windows") throw new Error("A toolchain de Android/Windows não está instalada. Não é possível gerar APK/EXE neste ambiente.");
            project.status = "building"; await updateStudioProject(sandbox, project);
            const run = await runProjectCommand(sandbox, projectId, project.kind === "python" ? "python-check" : "build");
            buildStatus = run.exitCode === 0 ? "success" : "failed";
            let artifactPath: string | undefined;
            let size: number | undefined;
            if (run.exitCode === 0) {
              const generated = await createSourceArtifact(sandbox, projectId);
              artifactPath = "artifacts/source.zip"; size = generated.size;
              artifact = { name: "source.zip", path: artifactPath, size };
            }
            project.status = run.exitCode === 0 ? "ready" : "failed";
            project.builds = [{ id: randomUUID(), status: run.exitCode === 0 ? "success" as const : "failed" as const, createdAt: Date.now(), log: run.log, ...(artifactPath ? { artifactPath } : {}) }, ...project.builds].slice(0, 20);
            project.updatedAt = Date.now(); await updateStudioProject(sandbox, project);
            result = { status: buildStatus, exitCode: run.exitCode, log: run.log, artifact };
            break;
          }
          default:
            throw new Error("Ferramenta desconhecida.");
        }
        toolResults.push({ tool: call.function.name, result });
        messages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: JSON.stringify(result) });
      }
    }

    if (!finalText) finalText = "A execução atingiu o limite de etapas. O projeto e os arquivos criados foram preservados.";
    const project = projectId ? (await findStudioProject(sandbox, projectId)).project : null;
    return Response.json({ answer: finalText, project, previewUrl: previewUrl || project?.previewUrl || null, artifact, buildStatus, toolResults });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Falha ao executar o Faruvo Studio.";
    return Response.json({ error: message }, { status: message.includes("Sandbox") || message.includes("OIDC") ? 503 : 500 });
  }
}
