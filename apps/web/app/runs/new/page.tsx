import { WORKLOAD_LIMITS } from "@model-lab/build-arena-runner";
import { TopBar } from "@/components/shell/TopBar";
import { NewRunWizard } from "@/components/new-run/NewRunWizard";
import {
  listEndpointAvailability,
  resolveJudgeConfig,
  resolveMaxOutputTokens,
} from "@/lib/server/run-service";
import { isReadOnly } from "@/lib/server/read-only";
import { loadPackFromDisk } from "@/lib/server/packs";
import { fixtures } from "@/lib/data";
import { getModelCatalog } from "@/lib/server/model-catalog";
import { EmptyState } from "@/components/ui/primitives";

export default async function Page() {
  const readOnly = isReadOnly();
  const catalog = readOnly ? null : await getModelCatalog();
  const availability = readOnly ? [] : await listEndpointAvailability();
  // Only expose counts. Prompts and answer keys stay on the server.
  const packTaskCounts: Record<string, number> = {};
  for (const { slug, kind, taskCount } of fixtures.benchmarkPacks) {
    const disk = loadPackFromDisk(slug);
    if (!disk || kind !== disk.kind || (kind === "eval" && !disk.tasks?.length)) continue;
    packTaskCounts[slug] = disk.tasks?.length ?? taskCount;
  }
  return (
    <>
      <TopBar title="New Run" />
      {catalog === null ? (
        <main style={{ padding: 20 }}>
          <EmptyState
            title="This instance is read-only"
            hint="Run Model Lab in a writable workspace to create benchmarks. Existing results remain available under Runs."
          />
        </main>
      ) : (
        <NewRunWizard
          maxOutputTokens={resolveMaxOutputTokens()}
          maxResponses={WORKLOAD_LIMITS.totalSamples}
          judgeEnabled={resolveJudgeConfig("build-arena") !== undefined}
          endpointAvailability={availability}
          models={catalog.models.map(({ endpoint, model, displayName, releasedAt, recent }) => ({
            endpoint,
            model,
            displayName,
            releasedAt,
            recent,
          }))}
          catalog={{ source: catalog.source, fetchedAt: catalog.fetchedAt }}
          packTaskCounts={packTaskCounts}
        />
      )}
    </>
  );
}
