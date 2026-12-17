import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { MemoryStore, SqliteStore, demoFixtures, type RunStore } from "@model-lab/store";
import type { HumanAnnotation } from "@model-lab/schemas";
import { runManifest } from "@model-lab/schemas/fixtures";
import type { ShareCardContent, ShareCardRow } from "../components/share/ShareCard";
import { getRunView, listAllRuns } from "../lib/server/loaders";
import { buildAltText, buildCsv, buildJson, buildPostDraft } from "../lib/share/export-data";
import { modelScoreSource, scoreAxisLabel } from "../lib/score-presentation";
import { buildPairQueue } from "../lib/server/pairs";
import { GET as storeHealth } from "../app/api/health/store/route";
import { NextRequest } from "next/server";
import { acquireRunAdmission, WorkloadLimitError } from "@model-lab/build-arena-runner";
import { POST as createRun } from "../app/api/runs/route";
import { POST as warmup } from "../app/api/models/warmup/route";
import { GET as providerHealth } from "../app/api/providers/health/route";
import { startRun as startServiceRun, subscribeRun } from "../lib/server/run-service";

test("service keeps admission through preparation and releases it despite metadata failure", async () => {
  const root = mkdtempSync(join(tmpdir(), "model-lab-service-workload-"));
  const before = { ...process.env };
  const key = Symbol.for("model-lab.store.singleton");
  const state = globalThis as typeof globalThis & { [key]?: unknown };
  const previous = state[key];
  const store = new MemoryStore();
  let prepare!: () => void;
  const prepared = new Promise<void>((resolve) => {
    prepare = resolve;
  });
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  store.createRun = async () => {
    prepare();
    await gate;
    throw new Error("synthetic metadata failure");
  };
  process.env.MODEL_LAB_DATA_DIR = root;
  process.env.MODEL_LAB_STORE = "memory";
  process.env.MODEL_LAB_MOCK_PROVIDERS = "1";
  state[key] = { backend: "memory", promise: Promise.resolve(store) };
  const permits: ReturnType<typeof acquireRunAdmission>[] = [];
  try {
    const starting = startServiceRun({
      name: "Verified control",
      mode: "verified",
      packSlug: "structured-json-mini",
      endpointIds: ["openai/gpt-5-mini"],
      samplesPerModel: 10,
      maxBudgetUsd: 2001,
    });
    await prepared;
    permits.push(acquireRunAdmission(root));
    assert.throws(() => acquireRunAdmission(root), /already has 2 active runs/);
    resume();
    const { runId } = await starting;
    const events = await subscribeRun(runId);
    assert.ok(events);
    const kinds = [];
    for await (const event of events) kinds.push(event.type);
    assert.ok(kinds.includes("run.completed"));
    // The finished feed remains registered, but its slot is reusable.
    permits.push(acquireRunAdmission(root));
  } finally {
    resume();
    for (const permit of permits) permit.release();
    if (previous === undefined) delete state[key];
    else state[key] = previous;
    process.env = before;
    rmSync(root, { recursive: true, force: true });
  }
});

test("API and service reject invalid or saturated workloads before metadata publication", async () => {
  const root = mkdtempSync(join(tmpdir(), "model-lab-api-workload-"));
  const before = { ...process.env };
  const key = Symbol.for("model-lab.store.singleton");
  const state = globalThis as typeof globalThis & { [key]?: unknown };
  const previous = state[key];
  const store = new MemoryStore();
  let writes = 0;
  const write = store.createRun.bind(store);
  store.createRun = async (...args) => {
    writes++;
    return write(...args);
  };
  process.env.MODEL_LAB_DATA_DIR = root;
  process.env.MODEL_LAB_STORE = "memory";
  process.env.MODEL_LAB_MOCK_PROVIDERS = "1";
  process.env.MODEL_LAB_READ_ONLY = "0";
  delete process.env.MODEL_LAB_APP_ORIGIN;
  state[key] = { backend: "memory", promise: Promise.resolve(store) };
  const input = {
    name: "Fixture",
    mode: "build-arena" as const,
    packSlug: "raycaster-oneshot",
    endpointIds: ["openai/gpt-5-mini"],
    samplesPerModel: 1,
  };
  const post = (body: unknown) =>
    createRun(
      new NextRequest("http://localhost/api/runs", {
        method: "POST",
        headers: { origin: "http://localhost", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const permits: ReturnType<typeof acquireRunAdmission>[] = [];
  try {
    for (const override of [
      { name: "x".repeat(201) },
      { samplesPerModel: 11 },
      { samplesPerModel: 1.5 },
      { endpointIds: [input.endpointIds[0]!, input.endpointIds[0]!] },
    ]) {
      assert.equal((await post({ ...input, ...override })).status, 400);
      await assert.rejects(startServiceRun({ ...input, ...override }), WorkloadLimitError);
    }
    await assert.rejects(
      startServiceRun({ ...input, mode: "verified", samplesPerModel: Infinity }),
      WorkloadLimitError,
    );
    permits.push(acquireRunAdmission(root), acquireRunAdmission(root));
    for (const mode of ["build-arena", "verified", "performance", "head-to-head", "custom"]) {
      const response = await post({
        ...input,
        mode,
        packSlug: mode === "verified" ? "structured-json-mini" : input.packSlug,
      });
      assert.equal(response.status, 429, await response.text());
      assert.equal(response.headers.get("Retry-After"), "5");
    }
    assert.equal(writes, 0);
  } finally {
    for (const permit of permits) permit.release();
    if (previous === undefined) delete state[key];
    else state[key] = previous;
    process.env = before;
    rmSync(root, { recursive: true, force: true });
  }
});

test("warm-up is opt-in, local, guarded, and rejects unlisted and remote models", async () => {
  const before = { ...process.env };
  const root = mkdtempSync(join(tmpdir(), "model-lab-warm-"));
  const original = globalThis.fetch;
  const seen: string[] = [];
  const post = (endpointId = "ollama/local-test", origin = "http://localhost") =>
    warmup(
      new Request("http://localhost/api/models/warmup", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({ endpointId }),
      }),
    );
  try {
    delete process.env.MODEL_LAB_APP_ORIGIN;
    process.env.MODEL_LAB_DATA_DIR = root;
    process.env.MODEL_LAB_READ_ONLY = "1";
    process.env.MODEL_LAB_MOCK_PROVIDERS = "0";
    process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434/v1";
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      seen.push(url);
      assert.equal(init?.redirect, "error");
      if (url.endsWith("/api/tags"))
        return Response.json({
          models: [
            { name: "local-test:latest" },
            { name: "external", remote_host: "https://example.invalid" },
          ],
        });
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, "local-test:latest");
      assert.equal(body.options.num_predict, 1);
      assert.ok(init?.signal);
      return Response.json({ done: true, eval_count: 1 });
    };
    assert.equal((await post()).status, 403);
    process.env.MODEL_LAB_READ_ONLY = "0";
    assert.equal((await post(undefined, "https://foreign.invalid")).status, 403);
    process.env.MODEL_LAB_MOCK_PROVIDERS = "1";
    assert.equal((await post()).status, 403);
    process.env.MODEL_LAB_MOCK_PROVIDERS = "0";
    assert.equal((await post("openai/paid")).status, 400);
    process.env.OLLAMA_BASE_URL = "https://other.invalid/v1";
    assert.equal((await post()).status, 400);
    assert.equal(seen.length, 0);
    process.env.OLLAMA_BASE_URL = "http://127.0.0.1:11434/v1";
    assert.equal((await post("ollama/external")).status, 404);
    assert.equal((await post("ollama/missing")).status, 404);
    const reply = await post();
    assert.equal(reply.status, 200);
    assert.equal((await reply.json()).generatedTokens, 1);
    assert.deepEqual(
      seen.filter((u) => !u.endsWith("/api/tags")),
      ["http://127.0.0.1:11434/api/generate"],
    );
  } finally {
    globalThis.fetch = original;
    process.env = before;
    rmSync(root, { recursive: true, force: true });
  }
});

test("actual health route shares a live batch and forced-mock refresh never joins it", async () => {
  const before = { ...process.env };
  const fetchBefore = globalThis.fetch;
  const key = Symbol.for("model-lab.provider-health.bounded");
  const state = globalThis as typeof globalThis & { [key]?: unknown };
  const previous = state[key];
  delete state[key];
  for (const name of Object.keys(process.env))
    if (name.endsWith("_API_KEY")) delete process.env[name];
  process.env.MODEL_LAB_MOCK_PROVIDERS = "0";
  process.env.OPENAI_API_KEY = "synthetic-health-fixture";
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const urls: string[] = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    await pending;
    return Response.json({ data: [], models: [] });
  };
  const request = () =>
    providerHealth(new NextRequest("http://localhost/api/providers/health?refresh=1"));
  try {
    const batch = Array.from({ length: 20 }, request);
    assert.equal(urls.length, 2, "only synthetic OpenAI and keyless Ollama should be probed");
    process.env.MODEL_LAB_MOCK_PROVIDERS = "1";
    const mocked = await (await request()).json();
    assert.ok(
      mocked.providers.every((p: { status: string }) =>
        ["mocked", "unsupported"].includes(p.status),
      ),
    );
    assert.equal(urls.length, 2);
    finish();
    await Promise.all(batch);
    assert.deepEqual((await (await request()).json()).providers, mocked.providers);
    process.env.MODEL_LAB_MOCK_PROVIDERS = "0";
    const cached = await (await request()).json();
    assert.equal(cached.cached, true);
    assert.ok(cached.retryAfterMs > 0);
    assert.equal(urls.length, 2);
  } finally {
    finish();
    globalThis.fetch = fetchBefore;
    process.env = before;
    if (previous === undefined) delete state[key];
    else state[key] = previous;
  }
});

test("store-health errors remove every JWT segment and other credentials", async () => {
  const cacheKey = Symbol.for("model-lab.store.singleton");
  const state = globalThis as typeof globalThis & { [cacheKey]?: unknown };
  const previousCache = state[cacheKey];
  const previousBackend = process.env.MODEL_LAB_STORE;
  const store = new MemoryStore();
  const jwt = [
    Buffer.from('{ "alg":"HS256"}').toString("base64url"),
    Buffer.from('{ "fixture":"private-marker"}').toString("base64url"),
    "synthetic-signature",
  ].join(".");
  const secrets = [jwt, "AIza" + "x".repeat(35), "sb_secret_" + "x".repeat(30)];
  try {
    process.env.MODEL_LAB_STORE = "memory";
    state[cacheKey] = { backend: "memory", promise: Promise.resolve(store) };
    store.listRuns = async () => {
      throw new Error(`store unavailable ${secrets.join(" ")}\nprivate second line`);
    };
    const response = await storeHealth();
    assert.equal(response.status, 503);
    const payload = await response.json();
    assert.match(payload.error, /^store unavailable/);
    assert.ok(payload.error.length <= 200);
    assert.ok(!payload.error.includes("private second line"));
    for (const secret of secrets.flatMap((value) => value.split("."))) {
      assert.ok(!payload.error.includes(secret));
    }
  } finally {
    if (previousCache === undefined) delete state[cacheKey];
    else state[cacheKey] = previousCache;
    if (previousBackend === undefined) delete process.env.MODEL_LAB_STORE;
    else process.env.MODEL_LAB_STORE = previousBackend;
  }
});

test("reading a demo vote queue never inserts votes, including on read failure", async () => {
  const cacheKey = Symbol.for("model-lab.store.singleton");
  const state = globalThis as typeof globalThis & { [cacheKey]?: unknown };
  const previousCache = state[cacheKey];
  const before = { ...process.env };
  const root = mkdtempSync(join(tmpdir(), "model-lab-pair-read-"));
  process.env.MODEL_LAB_DATA_DIR = root;
  try {
    for (const store of [new MemoryStore(), new SqliteStore(":memory:")]) {
      try {
        process.env.MODEL_LAB_STORE = store instanceof SqliteStore ? "sqlite" : "memory";
        state[cacheKey] = { backend: process.env.MODEL_LAB_STORE, promise: Promise.resolve(store) };
        const fixture = demoFixtures();
        fixture.votes = [];
        await store.seedDemo(fixture);
        const view = await getRunView(fixture.run.id, store);
        const write = store.upsertVote.bind(store);
        let writes = 0;
        store.upsertVote = async () => {
          writes++;
          throw new Error("read attempted a write");
        };
        for (const readOnly of ["0", "1"]) {
          process.env.MODEL_LAB_READ_ONLY = readOnly;
          for (let repeat = 0; repeat < 2; repeat++) {
            const queue = await buildPairQueue(view);
            assert.equal(queue.currentIndex, 1);
            assert.equal(queue.stats.votesCast, 0);
            assert.deepEqual(await store.listVotes(fixture.run.id), []);
          }
        }
        const read = store.listVotes.bind(store);
        store.listVotes = async () => {
          throw new Error("vote reads unavailable");
        };
        await buildPairQueue(view);
        assert.equal(writes, 0);
        store.listVotes = read;
        store.upsertVote = write;
        await store.seedDemo(demoFixtures());
        const votes = await store.listVotes(fixture.run.id);
        const queue = await buildPairQueue(await getRunView(fixture.run.id, store));
        assert.equal(queue.currentIndex, 5);
        assert.equal(queue.stats.votesCast, 4);
        assert.deepEqual(await store.listVotes(fixture.run.id), votes);
      } finally {
        if (store instanceof SqliteStore) store.close();
      }
    }
  } finally {
    if (previousCache === undefined) delete state[cacheKey];
    else state[cacheKey] = previousCache;
    for (const key of ["MODEL_LAB_STORE", "MODEL_LAB_READ_ONLY", "MODEL_LAB_DATA_DIR"]) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
    rmSync(root, { recursive: true, force: true });
  }
});

test("missing runs never render demo data, and empty stores remain empty", async () => {
  process.env.MODEL_LAB_STORE = "memory";
  const store = new MemoryStore();
  assert.deepEqual(await listAllRuns(store), []);
  for (const id of ["run_deadbeef", "run_8f3ac21e"]) {
    await assert.rejects(
      getRunView(id, store),
      (error: unknown) =>
        error instanceof Error &&
        "digest" in error &&
        error.digest === "NEXT_HTTP_ERROR_FALLBACK;404",
    );
  }
  await store.seedDemo(demoFixtures());
  const runs = await listAllRuns(store);
  assert.equal(runs.length, 1);
  assert.equal(runs[0]?.source, "fixtures");
  await assert.rejects(getRunView("run_deadbeef", store));
});

test("store failures propagate rather than becoming demo data or empty results", async () => {
  const store = new MemoryStore();
  const failure = new Error("storage unavailable");
  store.getRun = async () => {
    throw failure;
  };
  store.listRuns = async () => {
    throw failure;
  };
  await assert.rejects(getRunView("run_8f3ac21e", store), (error) => error === failure);
  await assert.rejects(listAllRuns(store), (error) => error === failure);
  const seeded = new MemoryStore();
  await seeded.seedDemo(demoFixtures());
  seeded.listSamples = async () => {
    throw failure;
  };
  await assert.rejects(getRunView("run_8f3ac21e", seeded), (error) => error === failure);
});

test("one human annotation does not relabel other models or recorded sample scores", async () => {
  const dataRoot = mkdtempSync(join(tmpdir(), "model-lab-ui-test-"));
  const previousRoot = process.env.MODEL_LAB_DATA_DIR;
  process.env.MODEL_LAB_DATA_DIR = dataRoot;
  try {
    const fixture = demoFixtures();
    fixture.run.id = "run_ui_truth";
    fixture.run.fingerprint = "ui-truth";
    fixture.runModels = fixture.runModels.map((model) => ({
      ...model,
      runId: fixture.run.id,
      visualSource: "browser",
    }));
    fixture.samples = fixture.samples.map((sample) => ({
      ...sample,
      runId: fixture.run.id,
      primaryScorer: "browser",
    }));
    fixture.artifacts = fixture.artifacts.map((artifact) => ({
      ...artifact,
      runId: fixture.run.id,
    }));
    fixture.events = fixture.events.map((event) => ({
      ...event,
      runId: fixture.run.id,
      message:
        event.type === "model.started" && event.endpointId === fixture.samples[0]?.endpointId
          ? "model · provider · mock"
          : event.message,
    }));
    fixture.votes = [];
    const store = new MemoryStore();
    await store.seedDemo(fixture);
    const first = fixture.samples[0]!;
    const annotation: HumanAnnotation = {
      runId: fixture.run.id,
      endpointId: first.endpointId,
      sampleIndex: first.sampleIndex,
      scoreOverride: 8.4,
      note: "reviewed",
      author: "test",
      at: "2026-09-18T00:00:00.000Z",
    };
    await store.insertAnnotation(annotation);
    // Simulate old persisted orphan records, which remain visible in the audit trail.
    const history = await store.listAnnotations(fixture.run.id);
    store.listAnnotations = async () => [
      ...history,
      { ...annotation, sampleIndex: 999, scoreOverride: 0 },
    ];
    const view = await getRunView(fixture.run.id, store as RunStore);
    assert.equal(view.source, "store");
    assert.deepEqual(view.mockedEndpointIds, [first.endpointId]);
    const rated = view.runModels.find((model) => model.endpointId === first.endpointId)!;
    assert.deepEqual(rated.visualScore, { value: 8.4, n: 1 });
    assert.equal(rated.visualSource, "human");
    assert.ok(
      view.runModels
        .filter((model) => model.endpointId !== first.endpointId)
        .every((model) => model.visualSource === "browser"),
    );
    assert.equal(view.samples[0]?.primaryScorer, "browser");
    assert.deepEqual(view.samples[0]?.score, first.score);
    assert.equal(view.annotations.length, 2);
    assert.equal(view.scoreAnnotations.length, 1);
    assert.equal(scoreAxisLabel(view.runModels.map(modelScoreSource)), "Score (sources vary)");
  } finally {
    if (previousRoot == null) delete process.env.MODEL_LAB_DATA_DIR;
    else process.env.MODEL_LAB_DATA_DIR = previousRoot;
    rmSync(dataRoot, { recursive: true, force: true });
  }
});

test("CSV, JSON, alt text and social copy retain mixed source, n, true zero and missing", () => {
  const base: ShareCardRow = {
    id: "browser-model",
    color: "#000",
    visual: "0.0",
    pct: 0,
    tests: "0/5",
    testsState: "warn",
    cost: "$0.20",
    visualValue: 0,
    scoreSource: "browser",
    visualN: 3,
    costUsd: 0.2,
    latencyMs: null,
    sampleCount: 3,
    failedSamples: 1,
    failureNote: "failed",
    mocked: true,
  };
  const rows: ShareCardRow[] = [
    base,
    {
      ...base,
      id: "human-model",
      visual: "8.4*",
      visualValue: 8.4,
      visualN: 1,
      scoreSource: "human",
    },
    {
      ...base,
      id: "missing-model",
      visual: "—",
      visualValue: null,
      visualN: null,
      scoreSource: "objective",
    },
  ];
  const content: ShareCardContent = {
    title: "Example",
    takeaway: "Inspect sources",
    date: "2026-09-18",
    methodology: "planned n=3/model",
    footnote: "Do not compare different sources",
    runLink: "run_ui_truth",
    showRepoLink: true,
  };
  const csv = buildCsv(rows);
  assert.match(csv, /score,score_source,score_n/);
  assert.match(csv, /browser-model,0\.0,browser,3/);
  assert.match(csv, /human-model,8\.4,human,1/);
  assert.match(csv, /missing-model,,objective,,/);
  assert.match(csv, /browser-model,0\.0,browser,3,0\/5,0\.20,,3,true/);
  const alt = buildAltText("Scorecard", rows, content);
  assert.match(alt, /Browser capability 0\.0 of 10, n=3/);
  assert.match(alt, /Human visual 8\.4 of 10, n=1/);
  assert.match(alt, /Objective accuracy not scored/);
  assert.match(alt, /synthetic mock output; simulated cost/);
  const post = buildPostDraft(rows, content);
  assert.match(post, /Objective accuracy not scored/);
  assert.match(post, /Do not compare different sources/);
  assert.match(post, /\[mock; simulated cost\]/);
  const json = JSON.parse(buildJson(runManifest, rows, content)) as { rows: ShareCardRow[] };
  assert.equal(json.rows[0]?.visualValue, 0);
  assert.equal(json.rows[2]?.visualValue, null);
  assert.equal(json.rows[1]?.scoreSource, "human");
  assert.equal(json.rows[0]?.mocked, true);
});
