import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_CALIBRATION_TIERS,
  DemoNarrator,
  DemoReport,
  DemoTimeline,
  SKILL_PROFILES,
  buildPlaytestConfigUrl,
  createSeededRng,
  createStagnationWatchdog,
  getDifficultyMeta,
  installDemoCursor,
  startStaticServer,
  summarizePlaytestTrials,
  writePlaytestArtifacts,
  type PlaytestConfigSnapshot,
  type PlaytestLiveMetrics,
  type PlaytestTrialRecord,
  type SkillProfileName,
  type TrialOutcome,
} from "@cognotik/e2e-demo-kit";
import { DEMO_ROOT, harness, showIntroSplash, showOutroSplash } from "../fixtures/demoHarness.ts";

const PLAYTEST_DIR = path.join(DEMO_ROOT, "playtest");
const REPO_ROOT = harness.config.repoRoot;
const TRIALS_PER_TIER = Math.max(
  1,
  Number.parseInt(process.env.PLAYTEST_TRIALS ?? "3", 10) || 3,
);
const TIERS = (process.env.PLAYTEST_TIERS ?? DEFAULT_CALIBRATION_TIERS.join(","))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const MAX_TRIAL_MS = Math.max(
  6_000,
  Number.parseInt(process.env.PLAYTEST_MAX_TRIAL_MS ?? "14000", 10) || 14_000,
);

const NARRATION = {
  intro:
    "Welcome to the Troggle difficulty calibration report. A fair Playwright bot reads only the visible 3D cube letters, searches adjacent paths using its own human-sized vocabulary trie, and types discovered words via keyboard input.",
  grade3:
    "At Grade 3, a 3 by 3 by 3 cube with 26-way corner adjacency, generous vowels, and 3-letter minimums lets an average player spot words quickly.",
  normal:
    "At Grade 10 Normal, the 4 by 4 by 4 cube with corner adjacency and 3-letter minimums sets the balanced tridimensional baseline.",
  insane:
    "At Insane difficulty, a 5 by 5 by 5 cube restricted to 6-way face adjacency, 5-letter minimums, and sparse vowels makes every valid word a genuine find.",
  outro:
    "All trial statistics, difficulty curves, and clickable configuration links are captured in the companion HTML report.",
} as const;

interface TroggleVisibleState {
  ready: boolean;
  size: number;
  depth: number;
  adjacency: "corner" | "edge" | "face";
  minWordLength: number;
  letters: string[];
  foundWords: string[];
}

interface TrieNode {
  c: Record<string, TrieNode>;
  w?: boolean;
}

let cachedTrie: TrieNode | null = null;

/**
 * Load a human-vocabulary prefix trie from the public dictionary file (client-side
 * lexicon owned by the simulated player, never reading the game's pre-solved board.words).
 */
function getBotVocabularyTrie(): TrieNode {
  if (cachedTrie) return cachedTrie;
  const raw = readFileSync(path.join(REPO_ROOT, "js", "data", "words.txt"), "utf8");
  const root: TrieNode = { c: Object.create(null) };
  for (const line of raw.split(/\r?\n/)) {
    const w = line.trim().toLowerCase();
    if (w.length < 3 || w.length > 7 || !/^[a-z]+$/.test(w)) continue;
    let node = root;
    for (let i = 0; i < w.length; i += 1) {
      const ch = w[i];
      if (!node.c[ch]) node.c[ch] = { c: Object.create(null) };
      node = node.c[ch];
    }
    node.w = true;
  }
  cachedTrie = root;
  return root;
}

function buildNeighbors(size: number, depth: number, adjacency: "corner" | "edge" | "face"): number[][] {
  const deltas: Array<[number, number, number]> = [];
  for (let dz = -1; dz <= 1; dz += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        if (!dx && !dy && !dz) continue;
        const nz = Math.abs(dx) + Math.abs(dy) + Math.abs(dz);
        if (adjacency === "face" && nz !== 1) continue;
        if (adjacency === "edge" && nz > 2) continue;
        deltas.push([dx, dy, dz]);
      }
    }
  }
  const count = size * size * depth;
  const adj: number[][] = Array.from({ length: count }, () => []);
  for (let i = 0; i < count; i += 1) {
    const x = i % size;
    const y = Math.floor(i / size) % size;
    const z = Math.floor(i / (size * size));
    for (const [dx, dy, dz] of deltas) {
      const nx = x + dx;
      const ny = y + dy;
      const nz = z + dz;
      if (nx >= 0 && ny >= 0 && nz >= 0 && nx < size && ny < size && nz < depth) {
        adj[i].push(nx + ny * size + nz * size * size);
      }
    }
  }
  return adj;
}

/**
 * Bounded human-like local DFS on the visible 3D letter cube.
 */
function findNextHumanWord(
  state: TroggleVisibleState,
  adj: number[][],
  trie: TrieNode,
  tried: Set<string>,
  rng: () => number,
): { word: string; nodesVisited: number } | null {
  const count = state.letters.length;
  const starts = Array.from({ length: count }, (_, i) => i);
  for (let i = starts.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [starts[i], starts[j]] = [starts[j], starts[i]];
  }

  const maxNodes = 2800;
  let nodesVisited = 0;
  let foundWord: string | null = null;
  const visited = new Uint8Array(count);

  function dfs(idx: number, node: TrieNode, prefix: string) {
    if (foundWord || nodesVisited >= maxNodes) return;
    nodesVisited += 1;

    const raw = (state.letters[idx] || "").toLowerCase();
    let cur = node;
    for (let i = 0; i < raw.length; i += 1) {
      const next = cur.c[raw[i]];
      if (!next) return;
      cur = next;
    }
    const nextWord = prefix + raw;
    if (
      cur.w &&
      nextWord.length >= state.minWordLength &&
      !tried.has(nextWord)
    ) {
      foundWord = nextWord;
      return;
    }
    if (nextWord.length >= 7) return;

    visited[idx] = 1;
    for (const nb of adj[idx]) {
      if (visited[nb]) continue;
      dfs(nb, cur, nextWord);
      if (foundWord) break;
    }
    visited[idx] = 0;
  }

  for (const s of starts) {
    if (foundWord || nodesVisited >= maxNodes) break;
    dfs(s, trie, "");
  }

  return foundWord ? { word: foundWord, nodesVisited } : null;
}

async function runTroggleTrial(
  page: Page,
  appUrl: string,
  difficultyId: string,
  seedHex: string,
  skill: SkillProfileName,
  options?: { maxMs?: number; captureMid?: (label: string) => Promise<void> },
): Promise<PlaytestTrialRecord> {
  const profile = SKILL_PROFILES[skill];
  const rng = createSeededRng(`${difficultyId}:${seedHex}:${skill}`);
  const trie = getBotVocabularyTrie();
  const maxMs = options?.maxMs ?? MAX_TRIAL_MS;
  const queryUrl = buildPlaytestConfigUrl(appUrl, {
    difficultyId,
    seed: seedHex,
    extraParams: { autostart: 1 },
  });

  await page.goto(queryUrl, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => {
      const pt = (window as any).__cognotikPlaytest;
      return Boolean(pt && pt.getPhase() === "playing" && pt.getVisibleState()?.ready);
    },
    undefined,
    { timeout: 25_000 },
  );
  await page.waitForTimeout(160);

  const initialVisible = await page.evaluate(
    () => (window as any).__cognotikPlaytest.getVisibleState() as TroggleVisibleState,
  );
  const adj = buildNeighbors(
    initialVisible.size,
    initialVisible.depth,
    initialVisible.adjacency,
  );

  const watchdog = createStagnationWatchdog({
    maxStagnantMs: 8_000,
    maxTotalMs: maxMs,
  });

  const tried = new Set<string>(initialVisible.foundWords);
  let outcome: TrialOutcome = "timeout";
  let capturedMid = false;

  while (true) {
    const snap = await page.evaluate(() => {
      const pt = (window as any).__cognotikPlaytest;
      if (!pt) return null;
      return {
        phase: pt.getPhase() as string,
        metrics: pt.getMetrics() as PlaytestLiveMetrics,
        visible: pt.getVisibleState() as TroggleVisibleState,
      };
    });
    if (!snap) break;

    if (snap.phase === "won") {
      outcome = "won";
      break;
    }

    for (const w of snap.visible.foundWords) tried.add(w);

    const candidate = findNextHumanWord(snap.visible, adj, trie, tried, rng);
    if (candidate) {
      tried.add(candidate.word);
      // Human visual search + typing latency scales with search effort & cube complexity
      const adjPenalty =
        snap.visible.adjacency === "face" ? 260 : snap.visible.adjacency === "edge" ? 130 : 0;
      const scanMs = Math.min(
        1050,
        Math.round(
          profile.thinkMs * 0.75 +
            Math.min(380, candidate.nodesVisited * 0.35) +
            adjPenalty +
            (snap.visible.size - 3) * 90,
        ),
      );
      await page.waitForTimeout(scanMs);

      const wordToType =
        rng() < profile.mistakeRate ? `${candidate.word}z` : candidate.word;
      const input = page.locator("#word-input");
      await input.click();
      await input.fill("");
      await page.keyboard.type(wordToType, { delay: 20 });
      await page.locator("#btn-submit").click();
      await page.waitForTimeout(90);
    } else {
      await page.waitForTimeout(200);
    }

    if (!capturedMid && options?.captureMid && watchdog.elapsedMs() >= Math.min(3500, maxMs * 0.45)) {
      capturedMid = true;
      await options.captureMid(`${difficultyId} (${seedHex})`);
    }

    const fp = `${snap.metrics.score}:${snap.metrics.moves}:${snap.metrics.mistakes}`;
    const status = watchdog.tick(fp);
    if (status !== "ok") {
      outcome = status;
      break;
    }
  }

  const finalSnap = await page.evaluate(() => {
    const pt = (window as any).__cognotikPlaytest;
    return {
      cfg: pt.getConfig() as PlaytestConfigSnapshot,
      metrics: pt.getMetrics() as PlaytestLiveMetrics,
    };
  });

  return {
    gameId: "troggle",
    difficultyId,
    difficultyRank: getDifficultyMeta(difficultyId).rank,
    levelOrMode: finalSnap.cfg.levelOrMode ?? "cube",
    seed: seedHex,
    skillProfile: skill,
    outcome,
    score: finalSnap.metrics.score,
    elapsedMs: Math.max(finalSnap.metrics.elapsedMs, watchdog.elapsedMs()),
    moves: finalSnap.metrics.moves ?? 0,
    progress: finalSnap.metrics.progress ?? 0,
    mistakes: finalSnap.metrics.mistakes ?? 0,
    configUrl: buildPlaytestConfigUrl("../../index.html", {
      difficultyId,
      seed: seedHex,
    }),
    params: finalSnap.cfg.params,
    custom: finalSnap.metrics.custom,
    timestamp: new Date().toISOString(),
  };
}

test.describe("Troggle — Fair Playtest & Difficulty Calibration", () => {
  test("runs multi-seed difficulty benchmark and builds narrated HTML analysis report", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const server = await (harness.config.startServer
      ? harness.config.startServer()
      : startStaticServer({
          rootDir: harness.config.repoRoot,
          ...(harness.config.server ?? {}),
        }));

    const timeline = new DemoTimeline({
      slug: "playtest",
      title: "Troggle — Difficulty Playtest & Calibration",
    });
    const report = new DemoReport({
      demoDir: PLAYTEST_DIR,
      demoRoot: DEMO_ROOT,
      slug: "playtest",
      title: "Troggle — Difficulty Playtest & Calibration Report",
      projectName: "Troggle",
      tokensCssPath: harness.config.tokensCssPath,
      timeline,
    });
    const narrator = new DemoNarrator({
      demoDir: PLAYTEST_DIR,
      ...(harness.config.narrator ?? {}),
    });

    report.init();
    await installDemoCursor(page);
    await narrator.prerender(Object.values(NARRATION));
    narrator.start();

    const trials: PlaytestTrialRecord[] = [];

    try {
      await showIntroSplash(page, narrator, {
        badge: "Playtest Analysis",
        title: "Troggle",
        subtitle: "Fair Simulated Player · Empirical Difficulty Calibration",
        commands: ["playtest:bench", "playtest:report"],
      });

      report.startSection("Empirical Benchmark Sweep");
      report.logNarration(NARRATION.intro);

      const showcaseTiers = new Set(["grade-3", "grade-10", "insane"]);
      for (const tier of TIERS) {
        for (let i = 0; i < TRIALS_PER_TIER; i += 1) {
          const seedHex = `a10${i + 1}`;
          const isShowcase = i === 0 && showcaseTiers.has(tier);
          const rec = await runTroggleTrial(page, server.url, tier, seedHex, "average", {
            captureMid: isShowcase
              ? async (label) => {
                  await report.capture(
                    page,
                    `mid-${tier}`,
                    `Live fair-bot 3D word search at ${label}.`,
                  );
                }
              : undefined,
          });
          trials.push(rec);
        }
      }
      report.endSection("passed");

      report.startSection("Difficulty Contrast Showcase");
      for (const [tier, line] of [
        ["grade-3", NARRATION.grade3],
        ["grade-10", NARRATION.normal],
        ["insane", NARRATION.insane],
      ] as const) {
        report.logNarration(line);
        await narrator.speakDuring(page, line, async () => {
          await runTroggleTrial(page, server.url, tier, "b201", "average", {
            maxMs: narrator.enabled ? 7000 : 2500,
          });
        });
        await report.capture(
          page,
          `showcase-${tier}`,
          `End-of-clip state at ${getDifficultyMeta(tier).label}.`,
        );
      }
      report.endSection("passed");

      const summary = summarizePlaytestTrials(trials, {
        gameId: "troggle",
        gameTitle: "Troggle",
        archetype: "3D Boggle / Timed Word Score",
        scoringMode: "endless-score",
        notes: [
          `Fair vocabulary-trie bot reading ONLY the visible 3D letter cube (never reading pre-solved board.words).`,
          `Average profile: ${SKILL_PROFILES.average.thinkMs}ms base think time, ${Math.round(SKILL_PROFILES.average.mistakeRate * 100)}% typo rate.`,
          `Tested ${TRIALS_PER_TIER} seeded trials across ${TIERS.length} difficulty tiers.`,
        ],
      });
      writePlaytestArtifacts(PLAYTEST_DIR, trials, summary);
      report.attachPlaytestSummary(summary);

      report.startSection("Calibration Summary");
      report.logNarration(NARRATION.outro);
      await narrator.say(page, NARRATION.outro);
      await showOutroSplash(page, narrator);
      report.endSection("passed");

      expect(trials.length).toBeGreaterThan(0);
    } finally {
      const video = page.video();
      await page.close().catch(() => {});
      const rawVideoPath = video ? await video.path().catch(() => undefined) : undefined;
      if (narrator.enabled && rawVideoPath) {
        const composed = narrator.composeVideo(rawVideoPath);
        if (composed) {
          report.setVideo(composed);
        }
      }
      report.write();
      await server.stop();
    }
  });
});
