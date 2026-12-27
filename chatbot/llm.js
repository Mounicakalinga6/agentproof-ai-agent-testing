// One small client for any OpenAI-compatible chat endpoint.
// Default: Ollama running locally (free, offline). Switch provider with env vars only:
//   LLM_BASE_URL  (default http://localhost:11434/v1)
//   LLM_MODEL     (default qwen2.5:7b)
//   LLM_API_KEY   (not needed for Ollama)
const BASE_URL = process.env.LLM_BASE_URL ?? 'http://localhost:11434/v1';
const DEFAULT_MODEL = process.env.LLM_MODEL ?? 'qwen2.5:7b';
const API_KEY = process.env.LLM_API_KEY ?? 'ollama';
const TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 120_000);

export async function chatCompletion({ messages, tools, temperature = 0.2, json = false, model = DEFAULT_MODEL }) {
  const body = { model, messages, temperature };
  if (tools?.length) body.tools = tools;
  if (json) body.response_format = { type: 'json_object' };

  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`LLM request failed: ${res.status} ${await res.text()}`);
  const data = await res.json();
  return data.choices[0].message;
}
