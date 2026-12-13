import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { Sandbox } from "@vercel/sandbox";

export type StudioProject = {
  id: string;
  name: string;
  kind: "web" | "python" | "android" | "windows" | "library" | "other";
  createdAt: number;
  updatedAt: number;
  status: "draft" | "building" | "ready" | "failed";
  files: string[];
  builds: Array<{ id: string; status: "success" | "failed"; createdAt: number; log: string; artifactPath?: string }>;
  previewUrl?: string;
};

type WorkspaceIndex = { projects: StudioProject[] };

const ROOT = "/vercel/sandbox/faruvo-studio";
const MAX_PROJECTS = 30;
const MAX_FILES_PER_WRITE = 80;
const MAX_FILE_BYTES = 1_000_000;
const MAX_TOTAL_WRITE_BYTES = 5_000_000;
const COMMAND_TIMEOUT = 8 * 60 * 1000;

export function projectRoot(projectId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(projectId)) throw new Error("Identificador de projeto inválido.");
  return path.posix.join(ROOT, "projects", projectId);
}

export function safeProjectPath(projectId: string, relativePath: string) {
  const root = projectRoot(projectId);
  if (typeof relativePath !== "string" || !relativePath.trim() || relativePath.length > 240) {
    throw new Error("Caminho de arquivo inválido.");
  }
  const normalized = relativePath.replace(/\\/g, "/");
  if (normalized.startsWith("/") || normalized.includes("\0") || normalized.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("O caminho solicitado não é permitido.");
  }
  const absolute = path.posix.resolve(root, normalized);
  if (absolute !== root && !absolute.startsWith(root + "/")) throw new Error("Caminho fora do projeto.");
  return absolute;
}

export function userWorkspaceName(email: string) {
  const digest = createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
  return "faruvo-studio-" + digest;
}

export async function getWorkspace(email: string) {
  if (!process.env.VERCEL && !process.env.VERCEL_OIDC_TOKEN) {
    throw new Error("O ambiente de Sandbox está disponível no deploy da Vercel. Para desenvolvimento local, vincule o projeto com a CLI da Vercel e execute vercel env pull.");
  }
  return Sandbox.getOrCreate({
    name: userWorkspaceName(email),
    persistent: true,
    snapshotExpiration: 0,
    keepLastSnapshots: { count: 1 },
    resume: true,
    timeout: COMMAND_TIMEOUT,
    resources: { vcpus: 1 },
    ports: [3000],
    networkPolicy: {
      allow: {
        "registry.npmjs.org": [],
        "registry.yarnpkg.com": [],
        "registry.npmjs.com": [],
        "github.com": [],
        "codeload.github.com": [],
        "objects.githubusercontent.com": [],
        "pypi.org": [],
        "files.pythonhosted.org": [],
      },
    },
  });
}


async function ensureDirectory(sandbox: Sandbox, directory: string) {
  const result = await sandbox.runCommand("mkdir", ["-p", "--", directory]);
  if (result.exitCode !== 0) {
    throw new Error((await result.stderr()).slice(0, 1000) || "Não foi possível criar a pasta do projeto.");
  }
}

export async function readWorkspaceIndex(sandbox: Sandbox): Promise<WorkspaceIndex> {
  await ensureDirectory(sandbox, ROOT);
  const file = await sandbox.readFileToBuffer({ path: path.posix.join(ROOT, "projects.json") });
  if (!file) return { projects: [] };
  try {
    const parsed = JSON.parse(file.toString("utf8")) as WorkspaceIndex;
    return { projects: Array.isArray(parsed.projects) ? parsed.projects : [] };
  } catch {
    return { projects: [] };
  }
}

export async function writeWorkspaceIndex(sandbox: Sandbox, index: WorkspaceIndex) {
  await sandbox.writeFiles([{
    path: path.posix.join(ROOT, "projects.json"),
    content: Buffer.from(JSON.stringify(index), "utf8"),
  }]);
}

export async function createStudioProject(sandbox: Sandbox, name: string, kind: StudioProject["kind"]) {
  const index = await readWorkspaceIndex(sandbox);
  if (index.projects.length >= MAX_PROJECTS) throw new Error("Você atingiu o limite de 30 projetos.");
  const project: StudioProject = {
    id: randomUUID(),
    name: name.trim().slice(0, 70) || "Novo projeto",
    kind,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    status: "draft",
    files: [],
    builds: [],
  };
  await ensureDirectory(sandbox, projectRoot(project.id));
  await writeWorkspaceIndex(sandbox, { projects: [project, ...index.projects] });
  return project;
}

export async function findStudioProject(sandbox: Sandbox, projectId: string) {
  const index = await readWorkspaceIndex(sandbox);
  const project = index.projects.find((item) => item.id === projectId);
  if (!project) throw new Error("Projeto não encontrado.");
  return { index, project };
}

export async function updateStudioProject(sandbox: Sandbox, project: StudioProject) {
  const index = await readWorkspaceIndex(sandbox);
  const projects = index.projects.map((item) => item.id === project.id ? project : item);
  await writeWorkspaceIndex(sandbox, { projects });
}

export async function writeProjectFiles(sandbox: Sandbox, projectId: string, files: Array<{ path: string; content: string }>) {
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_FILES_PER_WRITE) {
    throw new Error("Envie entre 1 e 80 arquivos por operação.");
  }
  let total = 0;
  const writes = files.map((file) => {
    if (!file || typeof file.path !== "string" || typeof file.content !== "string") throw new Error("Arquivo inválido.");
    const absolute = safeProjectPath(projectId, file.path);
    const size = Buffer.byteLength(file.content, "utf8");
    if (size > MAX_FILE_BYTES) throw new Error("Cada arquivo pode ter no máximo 1 MB.");
    total += size;
    return { path: absolute, content: Buffer.from(file.content, "utf8") };
  });
  if (total > MAX_TOTAL_WRITE_BYTES) throw new Error("O conjunto de arquivos excede 5 MB por operação.");
  for (const file of writes) await ensureDirectory(sandbox, path.posix.dirname(file.path));
  await sandbox.writeFiles(writes);
  const { project } = await findStudioProject(sandbox, projectId);
  const paths = new Set(project.files);
  files.forEach((file) => paths.add(file.path));
  project.files = [...paths].sort();
  project.updatedAt = Date.now();
  await updateStudioProject(sandbox, project);
  return project;
}

export async function listProjectFiles(sandbox: Sandbox, projectId: string) {
  const root = projectRoot(projectId);
  const result = await sandbox.runCommand({
    cmd: "find",
    args: [root, "-type", "f", "-not", "-path", "*/node_modules/*", "-not", "-path", "*/.next/*", "-not", "-path", "*/.git/*", "-printf", "%P\\n"],
    cwd: root,
  });
  if (result.exitCode !== 0) throw new Error((await result.stderr()).slice(0, 2000) || "Não foi possível listar os arquivos.");
  return (await result.stdout()).split(/\r?\n/).filter(Boolean).slice(0, 1000);
}

export async function runProjectCommand(sandbox: Sandbox, projectId: string, action: "install" | "test" | "build" | "python-check" | "python-install" | "python-test") {
  const cwd = projectRoot(projectId);
  if (action === "python-install") {
    const requirements = await sandbox.readFileToBuffer({ path: path.posix.join(cwd, "requirements.txt") });
    if (!requirements) return { exitCode: 0, log: "Nenhum requirements.txt encontrado; nenhuma dependência Python foi instalada." };
    const venv = await sandbox.runCommand({ cmd: "python3", args: ["-m", "venv", ".venv"], cwd });
    if (venv.exitCode !== 0) return { exitCode: venv.exitCode, log: (await venv.stderr()).slice(-12_000) };
    const install = await sandbox.runCommand({ cmd: path.posix.join(cwd, ".venv/bin/pip"), args: ["install", "-r", "requirements.txt"], cwd });
    return { exitCode: install.exitCode, log: ((await install.stdout()) + "\n" + (await install.stderr())).trim().slice(-24_000) };
  }
  const commands: Record<Exclude<typeof action, "python-install">, { cmd: string; args: string[] }> = {
    install: { cmd: "npm", args: ["install", "--no-audit", "--no-fund"] },
    test: { cmd: "npm", args: ["test", "--", "--run"] },
    build: { cmd: "npm", args: ["run", "build"] },
    "python-check": { cmd: "python3", args: ["-m", "compileall", "-q", "."] },
    "python-test": { cmd: "python3", args: ["-m", "unittest", "discover", "-v"] },
  };
  const selected = commands[action];
  const result = await sandbox.runCommand({
    cmd: selected.cmd,
    args: selected.args,
    cwd,
  });
  const log = ((await result.stdout()) + "\n" + (await result.stderr())).trim().slice(-24_000);
  return { exitCode: result.exitCode, log };
}

export async function startProjectPreview(sandbox: Sandbox, projectId: string) {
  const cwd = projectRoot(projectId);
  const packageFile = await sandbox.readFileToBuffer({ path: path.posix.join(cwd, "package.json") });
  if (!packageFile) throw new Error("Este projeto não possui package.json.");
  const pkg = JSON.parse(packageFile.toString("utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  const hasNext = Boolean(pkg.dependencies?.next || pkg.devDependencies?.next);
  const args = hasNext
    ? ["run", "dev", "--", "--hostname", "0.0.0.0", "--port", "3000"]
    : ["run", "dev", "--", "--host", "0.0.0.0", "--port", "3000"];
  const command = await sandbox.runCommand({ cmd: "npm", args, cwd, detached: true });
  if (!command) throw new Error("Não foi possível iniciar o servidor de desenvolvimento.");
  let ready = false;
  for (let attempt = 0; attempt < 20; attempt++) {
    const ping = await sandbox.runCommand("curl", ["-fsS", "--max-time", "2", "http://127.0.0.1:3000/"]);
    if (ping.exitCode === 0) { ready = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  if (!ready) throw new Error("O servidor não ficou pronto. Confira os logs e tente novamente.");
  return sandbox.domain(3000);
}

export async function createSourceArtifact(sandbox: Sandbox, projectId: string) {
  const root = projectRoot(projectId);
  const artifacts = path.posix.join(root, "artifacts");
  await ensureDirectory(sandbox, artifacts);
  const zipPath = path.posix.join(artifacts, "source.zip");
  const script = [
    "import os, zipfile",
    "root = " + JSON.stringify(root),
    "output = " + JSON.stringify(zipPath),
    "excluded = {'node_modules', '.next', '.git', '.venv', 'artifacts', '__pycache__'}",
    "with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:",
    "    for current, dirs, files in os.walk(root):",
    "        dirs[:] = [name for name in dirs if name not in excluded]",
    "        for name in files:",
    "            if name.startswith('.env') or name == '.npmrc' or name.endswith(('.pem', '.key')): continue",
    "            full = os.path.join(current, name)",
    "            archive.write(full, os.path.relpath(full, root))",
  ].join("\n");
  const result = await sandbox.runCommand({ cmd: "python3", args: ["-c", script], cwd: root });
  if (result.exitCode !== 0) throw new Error((await result.stderr()).slice(0, 2000) || "Não foi possível gerar o ZIP.");
  const file = await sandbox.readFileToBuffer({ path: zipPath });
  if (!file) throw new Error("O arquivo ZIP não foi encontrado após a criação.");
  return { path: zipPath, size: file.byteLength };
}

export async function deleteProjectFile(sandbox: Sandbox, projectId: string, relativePath: string) {
  const absolute = safeProjectPath(projectId, relativePath);
  const result = await sandbox.runCommand("rm", ["-f", "--", absolute]);
  if (result.exitCode !== 0) throw new Error((await result.stderr()).slice(0, 1000) || "Não foi possível excluir o arquivo.");
  const { project } = await findStudioProject(sandbox, projectId);
  project.files = project.files.filter((file) => file !== relativePath);
  project.updatedAt = Date.now();
  await updateStudioProject(sandbox, project);
  return project;
}

export async function renameProjectFile(sandbox: Sandbox, projectId: string, oldPath: string, newPath: string) {
  const source = safeProjectPath(projectId, oldPath);
  const destination = safeProjectPath(projectId, newPath);
  if (source === destination) throw new Error("O nome do arquivo não mudou.");
  await ensureDirectory(sandbox, path.posix.dirname(destination));
  const result = await sandbox.runCommand("mv", ["-T", "--", source, destination]);
  if (result.exitCode !== 0) throw new Error((await result.stderr()).slice(0, 1000) || "Não foi possível renomear o arquivo.");
  const { project } = await findStudioProject(sandbox, projectId);
  project.files = [...new Set(project.files.map((file) => file === oldPath ? newPath : file))].sort();
  project.updatedAt = Date.now();
  await updateStudioProject(sandbox, project);
  return project;
}

export async function runPythonScript(sandbox: Sandbox, projectId: string, relativePath: string) {
  if (!relativePath.endsWith(".py")) throw new Error("O script precisa ter extensão .py.");
  const scriptPath = safeProjectPath(projectId, relativePath);
  const exists = await sandbox.readFileToBuffer({ path: scriptPath });
  if (!exists) throw new Error("Script Python não encontrado.");
  const root = projectRoot(projectId);
  const venvPython = path.posix.join(root, ".venv/bin/python");
  const pythonCheck = await sandbox.runCommand("ls", ["-l", venvPython]);
  const command = pythonCheck.exitCode === 0 ? venvPython : "python3";
  const result = await sandbox.runCommand({ cmd: command, args: [scriptPath], cwd: root });
  return { exitCode: result.exitCode, log: ((await result.stdout()) + "\n" + (await result.stderr())).trim().slice(-24_000) };
}
