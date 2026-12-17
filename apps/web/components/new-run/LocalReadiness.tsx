"use client";

import { useState } from "react";
import type { ModelEndpoint } from "@model-lab/schemas";

/** A user request is the only path to inference before a benchmark. */
export function LocalReadiness({ models }: { models: ModelEndpoint[] }) {
  const [pending, setPending] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, string>>({});

  async function probe(endpointId: string) {
    if (pending) return;
    setPending(endpointId);
    let message = "Could not reach Ollama. Check the server and try again.";
    try {
      const response = await fetch("/api/models/warmup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpointId }),
        signal: AbortSignal.timeout(195_000),
      });
      const result = await response.json();
      if (response.ok && typeof result.elapsedMs === "number" && result.generatedTokens > 0)
        message = `Generated a token in ${(result.elapsedMs / 1000).toFixed(1)} s, including load time.`;
      else if (typeof result.error === "string") message = result.error;
    } catch {
      // Keep the fallback message. Starting a benchmark remains a separate decision.
    } finally {
      setStatus((current) => ({ ...current, [endpointId]: message }));
      setPending(null);
    }
  }
  if (!models.length) return null;
  return (
    <section style={{ padding: 14, border: "1px solid var(--color-border)", borderRadius: 8 }}>
      <strong>Check local readiness</strong>
      <p style={{ color: "var(--color-muted)", fontSize: 13, margin: "6px 0 12px" }}>
        Ollama lists these models. Warm one up with a one-token test before scoring. This uses local
        memory and can take up to three minutes. The test is excluded from scores.
      </p>
      {models.map(({ id, apiModel, modelId }) => (
        <div
          key={id}
          style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 8 }}
        >
          <button
            type="button"
            className="hover-border"
            disabled={pending !== null}
            style={{
              background: "var(--color-raised)",
              color: "var(--color-text)",
              border: "1px solid var(--color-border)",
              borderRadius: 6,
              padding: "7px 12px",
              cursor: pending ? "wait" : "pointer",
              overflowWrap: "anywhere",
              maxWidth: "100%",
            }}
            onClick={() => void probe(id)}
          >
            Warm up {apiModel ?? modelId}
          </button>
          <span role="status" style={{ color: "var(--color-muted)", fontSize: 12 }}>
            {pending === id
              ? "Loading and checking generation…"
              : (status[id] ?? "Generation not checked")}
          </span>
        </div>
      ))}
    </section>
  );
}
