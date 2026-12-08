export type TaskKind = "writing" | "programming" | "reasoning";

const FARUVO_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";
const FARUVO_VISION_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export function classifyTask(text: string): TaskKind {
  const normalized = text.toLocaleLowerCase("pt-BR");

  const websiteAnalysis = /\b(analis[ae]|an[aá]lise|avalie|inspecione|verifique|audite|revise)\b/.test(normalized) &&
    /\b(site|website|url|p[aá]gina)\b/.test(normalized);
  if (websiteAnalysis) return "reasoning";

  const programmingSignals =
    /\b(c[oó]digo|programa[cç][aã]o|programar|programador|desenvolver|desenvolvimento|corrigir|corrija|corrige|refatorar|implementar|implemente|implementei|altere|altera|adicionar|adicione|site|website|aplicativo|aplica[cç][aã]o|software|app|bug|debug|refator|fun[cç][aã]o|classe|typescript|javascript|python|java|kotlin|luau|lua|roblox|react|next\.js|html|css|sql|api|backend|frontend|terminal|npm|gradle|apk|\.tsx?|\.jsx?|\.py|\.lua)\b/.test(normalized) ||
    /\bsistema\s+(de|para)\s+(login|pagamento|gest[aã]o|estoque|usu[aá]rio|autentica[cç][aã]o)\b/.test(normalized);

  if (programmingSignals) return "programming";

  const reasoningSignals =
    /\b(racioc[ií]nio complexo|an[aá]lise aprofundada|an[aá]lise detalhada|prova matem[aá]tica|demonstre formalmente|dedu[cç][aã]o|trade-?off|arquitetura de decis[aã]o|avalie cen[aá]rios|compare cen[aá]rios|planejamento estrat[eé]gico|matem[aá]tica|c[aá]lculo|calcule|calcular|resolva a equa[cç][aã]o|equa[cç][aã]o|express[aã]o alg[eé]brica|porcentagem|fra[cç][aã]o|raiz quadrada|pot[eê]ncia|conta matem[aá]tica|contas matem[aá]ticas|somar|subtrair|multiplicar|dividir|multiplica[cç][aã]o|divis[aã]o|adi[cç][aã]o|subtra[cç][aã]o|quanto [eé] \d+)\b/.test(normalized);

  const arithmeticExpression = /\\d+(?:[.,]\\d+)?\\s*[+\\-×x*/÷]\\s*\\d+(?:[.,]\\d+)?/.test(normalized) || /\\b\\d*x\\s*[+\\-]\\s*\\d+\\s*=/.test(normalized);\n\n  if (reasoningSignals || arithmeticExpression || normalized.length > 1800) return "reasoning";
  return "writing";
}

export async function selectModel(_token: string, _task: TaskKind, vision = false): Promise<string> {
  return vision ? FARUVO_VISION_MODEL : FARUVO_MODEL;
}
