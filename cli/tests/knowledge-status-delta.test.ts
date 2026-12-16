import fs from "node:fs";

import { afterAll, describe, expect, it } from "vitest";

import { runStatus, type StatusPayload } from "../src/commands/status.js";
import { runDelta, type DeltaPayload } from "../src/commands/delta.js";
import { runContext } from "../src/commands/context.js";
import { advanceSource, commitFile, createKnowledgeFixture, knowledgeDoc, writeFile, type KnowledgeFixture } from "./knowledge-helpers.js";

const createdDirs: string[] = [];

afterAll(async () => {
  for (const dir of createdDirs) {
    await new Promise<void>((resolve) => setImmediate(resolve));
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
    } catch {
      // best-effort
    }
  }
});

async function makeFixture(prefix: string): Promise<KnowledgeFixture> {
  const fixture = await createKnowledgeFixture(
    prefix,
    { "src/a.ts": "export const a = 1;\n" },
    [{ id: "a.md", content: knowledgeDoc("guide", "A", { paths: ["src/a.ts"], body: "# A\n" }), scope: ["src/a.ts"] }]
  );
  createdDirs.push(fixture.base);
  return fixture;
}

function options(fixture: KnowledgeFixture) {
  return { cwd: fixture.source, source: fixture.source, knowledge: fixture.knowledgeRoot, registryDir: fixture.registryDir };
}

describe("status and delta diagnostics", () => {
  it("uses the same directory boundary for file routing and committed changes", async () => {
    const paths = ["src/api"];
    const fixture = await createKnowledgeFixture(
      "llmdoc-directory-",
      { "src/api/v1/get.ts": "1", "src/api2/get.ts": "1" },
      [{ id: "api.md", content: knowledgeDoc("guide", "API", { paths }), scope: paths }]
    );
    createdDirs.push(fixture.base);
    const opts = { ...options(fixture), json: true };
    advanceSource(fixture.source, { "src/api2/get.ts": "2" }, "unrelated sibling");
    expect(await runStatus(opts)).toMatchObject({ documents: { current: 1 } });
    expect(await runContext(["src/api/v1/get.ts", "src/api2/get.ts", "src/api/new.ts"], opts)).toMatchObject({
      impacted: [{ id: "api.md", matchedPaths: paths }],
      matchedDocumentCount: 1,
      unmappedFiles: ["src/api2/get.ts"]
    });
    advanceSource(fixture.source, { "src/api/v1/get.ts": "2" }, "related child");
    expect(await runStatus(opts)).toMatchObject({ reviewObligations: [{ id: "api.md", status: "needs_review" }] });
    expect(await runDelta(opts)).toMatchObject({ impacted: [{ id: "api.md", contentChanged: false }] });
  });

  it("uses glob escaping for a literal directory with brackets", async () => {
    const file = "src/app/[slug]/page.tsx";
    const sibling = "src/app/s/page.tsx";
    const paths = ["src/app/[[]slug]/**"];
    const fixture = await createKnowledgeFixture(
      "llmdoc-bracket-",
      { [file]: "1", [sibling]: "1" },
      [{ id: "routes.md", content: knowledgeDoc("guide", "Routes", { paths }), scope: paths }]
    );
    createdDirs.push(fixture.base);
    const opts = { ...options(fixture), json: true };
    expect(await runStatus(opts)).toMatchObject({ documents: { current: 1 } });
    expect(await runContext([file, sibling], opts)).toMatchObject({ unmappedFiles: [sibling] });
    advanceSource(fixture.source, { [file]: "2" }, "route changed");
    expect(await runDelta(opts)).toMatchObject({ impacted: [{ id: "routes.md" }] });
  });

  it.skipIf(process.platform === "win32")("preserves quoted Git paths in the tree, dirty state and committed diff", async () => {
    const file = "src/api/中文\\name\tline\nbreak.ts";
    const fixture = await createKnowledgeFixture(
      "llmdoc-quoted-",
      { [file]: "1", "src/api/plain.ts": "1" },
      [
        { id: "api.md", content: knowledgeDoc("guide", "API", { paths: ["src/api/**"] }), scope: ["src/api/**"] },
        { id: "leaf.md", content: knowledgeDoc("guide", "Leaf", { paths: ["src/api/中文*"] }), scope: ["src/api/中文*"] }
      ]
    );
    createdDirs.push(fixture.base);
    const opts = { ...options(fixture), json: true };
    expect(await runContext([file], opts)).toMatchObject({ matchedDocumentCount: 2, unmappedFiles: [] });
    writeFile(fixture.source, file, "2");
    const dirty = (await runStatus(opts)) as StatusPayload;
    expect(dirty.documents.current).toBe(2);
    expect(dirty.sourceBlockers).toMatchObject([{ code: "source_dirty", paths: [file] }]);
    advanceSource(fixture.source, { [file]: "2" }, "only quoted path changed");
    const delta = (await runDelta(opts)) as DeltaPayload;
    expect(delta.impacted.map((doc) => doc.id)).toEqual(["api.md", "leaf.md"]);
    for (const doc of delta.impacted) expect(doc.reasons).toContain(`Related committed source changed since validation: ${file}`);
  });

  it("reports the fixed revisions, three-state counts and no obligations for current knowledge", async () => {
    const fixture = await makeFixture("llmdoc-status-clean-");
    const status = (await runStatus({ ...options(fixture), json: true })) as StatusPayload;
    expect(status.schema).toBe("llmdoc.status/v1");
    expect(status.repositoryId).toBe(fixture.repositoryId);
    expect(status.sourceRevision).toBe(fixture.sourceHead);
    expect(status.knowledgeRevision).toBe(fixture.knowledgeHead);
    expect(status.documents).toEqual({ total: 1, current: 1, needsReview: 0, unverified: 0 });
    expect(status.reviewObligations).toEqual([]);
    expect(status.drafts).toEqual([]);
    expect(status.index.clean).toBe(true);

    const delta = (await runDelta({ ...options(fixture), json: true })) as DeltaPayload;
    expect(delta.schema).toBe("llmdoc.delta/v1");
    expect(delta.suggestedMode).toBe("light");
    expect(delta.impacted).toEqual([]);
  });

  it("raises review obligations when committed source under a scope changes", async () => {
    const fixture = await makeFixture("llmdoc-status-source-");
    advanceSource(fixture.source, { "src/a.ts": "export const a = 2;\n" }, "advance");

    const status = (await runStatus({ ...options(fixture), json: true })) as StatusPayload;
    expect(status.documents.needsReview).toBe(1);
    expect(status.reviewObligations.map((entry) => entry.id)).toEqual(["a.md"]);

    const delta = (await runDelta({ ...options(fixture), json: true })) as DeltaPayload;
    expect(delta.suggestedMode).toBe("light");
    expect(delta.impacted.map((impact) => impact.id)).toEqual(["a.md"]);
    expect(delta.impacted[0]!.contentChanged).toBe(false);
  });

  it("keeps knowledge current after an unrelated committed source change", async () => {
    const fixture = await makeFixture("llmdoc-status-unrelated-");
    commitFile(fixture.source, "src/other.ts", "export const other = 1;\n", "unrelated");

    const status = (await runStatus({ ...options(fixture), json: true })) as StatusPayload;
    expect(status.documents).toEqual({ total: 1, current: 1, needsReview: 0, unverified: 0 });
    expect(status.reviewObligations).toEqual([]);
  });

  it("reports a dirty source blocker without changing committed document validity", async () => {
    const fixture = await makeFixture("llmdoc-status-dirty-");
    writeFile(fixture.source, "src/uncommitted.ts", "export const draft = true;\n");

    const status = (await runStatus({ ...options(fixture), json: true })) as StatusPayload;
    expect(status.sourceBlockers.some((blocker) => blocker.code === "source_dirty")).toBe(true);
    expect(status.documents).toEqual({ total: 1, current: 1, needsReview: 0, unverified: 0 });
  });

  it("switches delta to deep when a document body is edited in the worktree", async () => {
    const fixture = await makeFixture("llmdoc-status-draft-");
    writeFile(fixture.knowledgeRoot, "docs/a.md", knowledgeDoc("guide", "A", { paths: ["src/a.ts"], body: "# A\n\nnew\n" }));

    const status = (await runStatus({ ...options(fixture), json: true })) as StatusPayload;
    expect(status.drafts).toContain("a.md");

    const delta = (await runDelta({ ...options(fixture), json: true })) as DeltaPayload;
    expect(delta.suggestedMode).toBe("deep");
    expect(delta.impacted[0]!.contentChanged).toBe(true);
  });

  it("does not modify the source repository while reporting status and delta", async () => {
    const fixture = await makeFixture("llmdoc-status-frozen-");
    const sourceHeadBefore = fixture.sourceHead;
    await runStatus({ ...options(fixture), json: true });
    await runDelta({ ...options(fixture), json: true });
    expect(fixture.sourceHead).toBe(sourceHeadBefore);
  });
});
