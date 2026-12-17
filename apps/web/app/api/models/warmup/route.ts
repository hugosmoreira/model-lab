import { z } from "zod";
import {
  acquireRunAdmission,
  DEFAULT_OLLAMA_BASE_URL,
  FsRunStore,
  RunCapacityError,
} from "@model-lab/build-arena-runner";
import { installedOllamaModel } from "@/lib/server/model-catalog";
import { readMutationJson } from "@/lib/server/mutation-body";
import { guardMutationRequest } from "@/lib/server/mutation-guard";
import { isReadOnly, readOnlyResponse } from "@/lib/server/read-only";

const selection = z.object({ endpointId: z.string().startsWith("ollama/").max(512) }).strict();
let busy = false;

/** Only the operator-configured, local Ollama service may receive a fixed probe. */
function localOrigin() {
  const base = URL.parse(process.env.OLLAMA_BASE_URL ?? DEFAULT_OLLAMA_BASE_URL);
  if (
    !base ||
    !["http:", "https:"].includes(base.protocol) ||
    !["127.0.0.1", "[::1]", "localhost"].includes(base.hostname) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !/^\/(?:v1\/?)?$/.test(base.pathname)
  )
    return null;
  return base.origin;
}

export async function POST(req: Request) {
  if (isReadOnly()) return readOnlyResponse();
  const rejected = guardMutationRequest(req);
  if (rejected) return rejected;
  if (process.env.MODEL_LAB_MOCK_PROVIDERS?.trim() === "1")
    return Response.json({ error: "Mock mode skips local inference." }, { status: 403 });
  const body = await readMutationJson(req);
  if (!body.ok) return body.response;
  const input = selection.safeParse(body.value);
  if (!input.success)
    return Response.json({ error: "Select an installed local model." }, { status: 400 });
  const origin = localOrigin();
  if (!origin)
    return Response.json({ error: "Warm-up requires a loopback Ollama server." }, { status: 400 });
  if (busy) return Response.json({ error: "A model is already warming up." }, { status: 429 });
  busy = true;
  let permit: ReturnType<typeof acquireRunAdmission> | undefined;
  try {
    permit = acquireRunAdmission(new FsRunStore().root);
    const model = await installedOllamaModel(input.data.endpointId);
    if (!model)
      return Response.json(
        { error: "Model unavailable. Refresh your model list." },
        { status: 404 },
      );
    const start = performance.now();
    const response = await fetch(`${origin}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(180_000)]),
      body: JSON.stringify({
        model,
        prompt: "Reply with OK.",
        stream: false,
        keep_alive: "5m",
        options: { num_predict: 1, temperature: 0 },
      }),
    });
    if (!response.ok) throw new Error("Ollama probe failed");
    const result = z
      .object({ done: z.literal(true), eval_count: z.number().int().positive() })
      .parse(await response.json());
    return Response.json({
      generatedTokens: result.eval_count,
      elapsedMs: Math.round(performance.now() - start),
    });
  } catch (error) {
    if (error instanceof RunCapacityError)
      return Response.json({ error: "Run capacity is busy. Try later." }, { status: 429 });
    return Response.json(
      { error: "Ollama could not generate a token. Check the local service and available memory." },
      { status: 503 },
    );
  } finally {
    busy = false;
    permit?.release();
  }
}
