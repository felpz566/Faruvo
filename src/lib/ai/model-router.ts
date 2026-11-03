export type TaskKind = "writing" | "programming" | "reasoning";

const FARUVO_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const FARUVO_VISION_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export function classifyTask(text: string): TaskKind {
  const normalized = text.toLocaleLowerCase("pt-BR");

  const programmingSignals =
    /\b(c[oó]digo|programa[cç][aã]o|programar|programador|desenvolver|desenvolvimento|corrigir|corrija|corrige|refatorar|implementar|implemente|implementei|altere|altera|adicionar|adicione|site|website|aplicativo|aplica[cç][aã]o|software|app|bug|debug|refator|fun[cç][aã]o|classe|typescript|javascript|python|java|kotlin|luau|lua|roblox|react|next\.js|html|css|sql|api|backend|frontend|terminal|npm|gradle|apk|\.tsx?|\.jsx?|\.py|\.lua)\b/.test(normalized) ||
    /\bsistema\s+(de|para)\s+(login|pagamento|gest[aã]o|estoque|usu[aá]rio|autentica[cç][aã]o)\b/.test(normalized);

  if (programmingSignals) return "programming";

  const reasoningSignals =
    /\b(passo a passo|racioc[ií]nio|raciocinar|analise|an[aá]lise|compare|comparar|avalie|avaliar|estrat[eé]gia|planeje|planejar|provar|demonstre|deduza|l[oó]gica|matem[aá]tica|complex[oa]|por que|por quê|causa|consequ[eê]ncia|trade-?off)\b/.test(normalized);

  if (reasoningSignals || normalized.length > 1800) return "reasoning";
  return "writing";
}

export async function selectModel(_token: string, _task: TaskKind, vision = false): Promise<string> {
  return vision ? FARUVO_VISION_MODEL : FARUVO_MODEL;
}
