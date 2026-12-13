import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { auth } from "@/auth";
import {
  createSourceArtifact,
  deleteProjectFile,
  createStudioProject,
  findStudioProject,
  getWorkspace,
  listProjectFiles,
  readWorkspaceIndex,
  renameProjectFile,
  runProjectCommand,
  runPythonScript,
  safeProjectPath,
  startProjectPreview,
  updateStudioProject,
  writeProjectFiles,
} from "@/lib/studio/engine";
import type { StudioProject } from "@/lib/studio/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

async function requireUser() {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();
  if (!email) return null;
  return email;
}

function jsonError(error: unknown, status = 400) {
  const message = error instanceof Error ? error.message : "Não foi possível concluir a operação.";
  return Response.json({ error: message }, { status });
}

export async function GET(request: NextRequest) {
  const email = await requireUser();
  if (!email) return Response.json({ error: "Entre na sua conta para acessar o Faruvo Studio." }, { status: 401 });
  try {
    const sandbox = await getWorkspace(email);
    const action = request.nextUrl.searchParams.get("action") || "projects";
    if (action === "projects") {
      const index = await readWorkspaceIndex(sandbox);
      return Response.json({ projects: index.projects });
    }
    const projectId = request.nextUrl.searchParams.get("projectId") || "";
    const { project } = await findStudioProject(sandbox, projectId);
    if (action === "files") {
      return Response.json({ files: await listProjectFiles(sandbox, projectId), project });
    }
    if (action === "file") {
      const relativePath = request.nextUrl.searchParams.get("path") || "";
      const absolutePath = safeProjectPath(projectId, relativePath);
      const file = await sandbox.readFileToBuffer({ path: absolutePath });
      if (!file) return Response.json({ error: "Arquivo não encontrado." }, { status: 404 });
      return Response.json({ path: relativePath, content: file.toString("utf8") });
    }
    if (action === "download") {
      const artifactPath = request.nextUrl.searchParams.get("path") || "";
      const approved = project.builds.some((build) => build.status === "success" && build.artifactPath === artifactPath);
      if (!approved || !artifactPath.startsWith("artifacts/")) {
        return Response.json({ error: "Artefato não encontrado." }, { status: 404 });
      }
      const file = await sandbox.readFileToBuffer({ path: safeProjectPath(projectId, artifactPath) });
      if (!file) return Response.json({ error: "O arquivo não existe mais." }, { status: 404 });
      return new Response(new Uint8Array(file), {
        headers: {
          "Content-Type": "application/zip",
          "Content-Length": String(file.byteLength),
          "Content-Disposition": 'attachment; filename="' + project.name.replace(/[^a-z0-9_-]/gi, "-").slice(0, 50) + '-source.zip"',
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
    return Response.json({ error: "Ação não reconhecida." }, { status: 404 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return jsonError(error, message.includes("Sandbox") || message.includes("OIDC") || message.includes("environment") ? 503 : 400);
  }
}

export async function POST(request: NextRequest) {
  const email = await requireUser();
  if (!email) return Response.json({ error: "Entre na sua conta para acessar o Faruvo Studio." }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return Response.json({ error: "Origem não permitida." }, { status: 403 });
  if (Number(request.headers.get("content-length") || 0) > 6_000_000) return Response.json({ error: "Solicitação muito grande." }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Corpo da solicitação inválido." }, { status: 400 });
  }
  try {
    const sandbox = await getWorkspace(email);
    const action = body.action;
    if (action === "create") {
      if (typeof body.name !== "string" || body.name.trim().length > 70) throw new Error("Informe um nome de projeto com até 70 caracteres.");
      const kind = ["web", "python", "android", "windows", "library", "other"].includes(String(body.kind))
        ? body.kind as StudioProject["kind"] : "other";
      const project = await createStudioProject(sandbox, body.name, kind);
      return Response.json({ project }, { status: 201 });
    }

    if (typeof body.projectId !== "string") throw new Error("Projeto não informado.");
    const { project } = await findStudioProject(sandbox, body.projectId);

    if (action === "writeFiles") {
      const updated = await writeProjectFiles(sandbox, project.id, body.files as Array<{ path: string; content: string }>);
      return Response.json({ project: updated });
    }
    if (action === "deleteFile") {
      if (typeof body.path !== "string") throw new Error("Informe o caminho do arquivo.");
      const updated = await deleteProjectFile(sandbox, project.id, body.path);
      return Response.json({ project: updated });
    }
    if (action === "renameFile") {
      if (typeof body.path !== "string" || typeof body.newPath !== "string") throw new Error("Informe o caminho atual e o novo caminho.");
      const updated = await renameProjectFile(sandbox, project.id, body.path, body.newPath);
      return Response.json({ project: updated });
    }
    if (action === "command") {
      const command = body.command;
      if (command !== "install" && command !== "test" && command !== "build" && command !== "python-check" && command !== "python-install" && command !== "python-test") {
        throw new Error("Comando não permitido.");
      }
      const result = await runProjectCommand(sandbox, project.id, command);
      return Response.json({ ...result, status: result.exitCode === 0 ? "success" : "failed" });
    }
    if (action === "preview") {
      const previewUrl = await startProjectPreview(sandbox, project.id);
      project.previewUrl = previewUrl;
      project.updatedAt = Date.now();
      await updateStudioProject(sandbox, project);
      return Response.json({ previewUrl });
    }
    if (action === "build") {
      if (project.kind === "android" || project.kind === "windows") throw new Error("A toolchain de Android/Windows ainda não está instalada neste ambiente. Nenhum APK ou EXE foi gerado.");
      project.status = "building";
      project.updatedAt = Date.now();
      await updateStudioProject(sandbox, project);
      const result = await runProjectCommand(sandbox, project.id, project.kind === "python" ? "python-check" : "build");
      const buildId = randomUUID();
      let artifactPath: string | undefined;
      let artifactSize: number | undefined;
      if (result.exitCode === 0) {
        const artifact = await createSourceArtifact(sandbox, project.id);
        artifactPath = "artifacts/source.zip";
        artifactSize = artifact.size;
      }
      project.status = result.exitCode === 0 ? "ready" : "failed";
      project.updatedAt = Date.now();
      project.builds = [{
        id: buildId,
        status: result.exitCode === 0 ? "success" as const : "failed" as const,
        createdAt: Date.now(),
        log: result.log,
        ...(artifactPath ? { artifactPath } : {}),
      }, ...project.builds].slice(0, 20);
      await updateStudioProject(sandbox, project);
      return Response.json({
        project,
        build: { id: buildId, status: result.exitCode === 0 ? "success" : "failed", log: result.log },
        artifact: artifactPath ? { name: "source.zip", path: artifactPath, size: artifactSize, type: "application/zip" } : null,
      });
    }
    return Response.json({ error: "Ação não reconhecida." }, { status: 404 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return jsonError(error, message.includes("Sandbox") || message.includes("OIDC") || message.includes("environment") ? 503 : 400);
  }
}
