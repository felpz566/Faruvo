export const MODEL_CATALOG = {
  defaultModel: "free/deepseek-v4.1-flash",
  providers: {
    apinex: { label: "APINex", description: "Modelos gratuitos ativos" },
    openrouter: { label: "OpenRouter", description: "Modelos gratuitos ativos" },
  },
  upcoming: {
    id: "fav-lunar-4.0",
    name: "Fav Lunar-4.0",
    status: "Aguardando deploy",
    available: false,
  },
} as const;

// Keep this allowlist aligned with the APINex daily-free catalogue.
export const APINEX_FREE_MODELS = [
  "free/glm-5.3-flashx",
  "free/hy4-flash",
  "free/gemini-4-hydrogen",
  "free/mimo-v2.6-pro",
  "free/qwen-3.8-max",
  "free/kimi-k3",
  "free/deepseek-v4.1-flash",
  "free/gemini-3.8-flash",
  "free/glm-5.3-flash",
  "free/deepseek-v4-pro-0813",
  "free/deepseek-v4-flash-0731",
  "free/muse-spark-1.3",
  "free/hy4",
  "free/glm-5.3",
  "free/minimax-m3.1-flash",
  "free/gpt-6-luna",
] as const;
