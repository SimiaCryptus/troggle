import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoTypeAndSubmitWord,
  installDemoCursor,
  loadSeededBoard,
  pickBoardWords,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Troggle rewards true three dimensional thinking. Words that cross multiple layers or span all three axes earn layer and volumetric bonuses.",
  volumetric:
    "Watch the toast badges as we submit high value multi layer and volumetric words found across the depth of the cube.",
  replay:
    "Click any word in your found list to replay its glowing three dimensional path right on the board.",
  results:
    "When the round ends, the results sheet summarizes your score, words per minute, and best word, while keeping missed answers neatly tucked away.",
  missed:
    "Expand missed words to discover high scoring paths you overlooked, or resume playing to keep hunting.",
  closing:
    "Every round doubles as a spatial review of what the cube was hiding.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "03-scoring-and-results",
    title: "Episode 3 — 3D Scoring, Replays & Results",
    narrationLines: Object.values(NARRATION),
  });
});

test.beforeEach(({}, testInfo) => {
  ep?.demo.startSection(testInfo.title);
});

test.afterEach(async ({ page }, testInfo) => {
  const video = page.video();
  if (video) {
    rawVideoPath = await video.path();
  }
  passed = testInfo.status === "passed";
  ep?.demo.endSection(passed ? "passed" : "failed", testInfo.duration);
});

test.afterAll(async () => {
  await ep?.stopAll(passed, rawVideoPath);
});

test("Episode 3: Score volumetric 3D words, replay paths, and inspect results", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 3",
    title: "3D Scoring, Replays & Results",
    subtitle:
      "Earn multi-layer and volumetric 3D bonuses, replay found paths, and explore missed words.",
    commands: ["▲ Layer Bonus", "◆ 3D Volume", "Results & Missed"],
  });

  await page.goto(appUrl);
  await loadSeededBoard(page, {
    size: 4,
    adjacency: "corner",
    seed: 0x8f31c2ab,
  });

  await narrator.say(page, NARRATION.intro);

  const volumetricWords = await pickBoardWords(page, {
    minLen: 5,
    requireVolumetric: true,
    limit: 3,
  });
  const fallbackWords = await pickBoardWords(page, {
    minLen: 4,
    requireMultiLayer: true,
    limit: 3,
  });
  const chosen = (volumetricWords.length >= 2 ? volumetricWords : fallbackWords).slice(
    0,
    3,
  );
  expect(chosen.length).toBeGreaterThanOrEqual(2);

  await narrator.speakDuring(page, NARRATION.volumetric, async () => {
    await demoTypeAndSubmitWord(page, chosen[0].word, paced);
    await demoTypeAndSubmitWord(page, chosen[1].word, paced);
    if (chosen[2]) {
      await demoTypeAndSubmitWord(page, chosen[2].word, paced);
    }
  });
  await demo.capture(
    page,
    "volumetric-scoring",
    `High-scoring multi-layer and 3D words found (${chosen.map((w) => w.word.toUpperCase()).join(", ")}).`,
  );

  await narrator.speakDuring(page, NARRATION.replay, async () => {
    const firstFoundBtn = page.locator("#found-list button").first();
    await demoClick(page, firstFoundBtn, paced, 900);
  });
  await demo.capture(
    page,
    "path-replay",
    "Replaying a found word illuminates its 3D pathline and letter chips.",
  );

  await narrator.speakDuring(page, NARRATION.results, async () => {
    await demoClick(page, page.locator("#btn-end"), paced, 600);
    await expect(page.locator("#results")).toBeVisible();
  });
  await demo.capture(
    page,
    "results-summary",
    "End-of-round Results dialog showing total points, best word, and round stats.",
  );

  await narrator.speakDuring(page, NARRATION.missed, async () => {
    await demoClick(page, page.locator("#res-missed-summary"), paced, 700);
  });
  await expect(page.locator("#res-missed li").first()).toBeVisible();
  await demo.capture(
    page,
    "missed-words",
    "Expanded Missed Words list revealing top-scoring words left on the cube.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
