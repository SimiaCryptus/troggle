import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoOrbit,
  demoTypeAndSubmitWord,
  installDemoCursor,
  loadSeededBoard,
  pickBoardWords,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  waitForCameraSettled,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Welcome to Troggle, tridimensional Boggle. Instead of a flat grid, you are exploring a floating four by four by four cube of letters.",
  orbit:
    "Drag anywhere on the canvas to orbit smoothly around the block and inspect hidden faces from every angle.",
  snaps:
    "Use the front, top, and isometric camera buttons to snap cleanly back to canonical viewpoints.",
  typing:
    "Spotted a word? Just start typing. Troggle traces a live three dimensional path through the cube as each letter appears, turning green when it forms a valid word.",
  found:
    "Submitting celebrates the path, adds the word to your found list, and updates your live score.",
  closing:
    "Next up, we will peel the cube apart and trace words by clicking letters directly in space.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "01-first-cube",
    title: "Episode 1 — Welcome to the 3D Cube",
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

test("Episode 1: Explore the 3D cube, orbit camera, and type words", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 1",
    title: "Welcome to the 3D Cube",
    subtitle:
      "Orbit a floating 4×4×4 letter block, snap camera views, and spell words with live 3D path previews.",
    commands: ["Orbit 3D", "Front / Top / Iso", "Type to Spell"],
  });

  await page.goto(appUrl);
  await loadSeededBoard(page, {
    size: 4,
    adjacency: "corner",
    seed: 0x8f31c2ab,
  });
  await expect(page.locator("#board")).toBeVisible();

  await narrator.say(page, NARRATION.intro);
  await demo.capture(
    page,
    "initial-cube",
    "Initial 4×4×4 Troggle cube in isometric view with timer and score HUD.",
  );

  await narrator.speakDuring(page, NARRATION.orbit, async () => {
    await demoOrbit(page, -180, -70, paced);
    await demoOrbit(page, 140, 50, paced);
  });
  await demo.capture(
    page,
    "orbited-cube",
    "Cube orbited freely to inspect letters along the side and rear layers.",
  );

  await narrator.speakDuring(page, NARRATION.snaps, async () => {
    await demoClick(page, page.locator("#btn-front"), paced, 500);
    await waitForCameraSettled(page);
    await demoClick(page, page.locator("#btn-top"), paced, 500);
    await waitForCameraSettled(page);
    await demoClick(page, page.locator("#btn-iso"), paced, 500);
    await waitForCameraSettled(page);
  });

  const candidates = await pickBoardWords(page, {
    minLen: 4,
    maxLen: 6,
    limit: 5,
  });
  expect(candidates.length).toBeGreaterThanOrEqual(2);

  await narrator.speakDuring(page, NARRATION.typing, async () => {
    const input = page.locator("#word-input");
    await demoClick(page, input, paced, 200);
    await input.fill("");
    const firstWord = candidates[0].word;
    if (paced) {
      for (const ch of firstWord) {
        await page.keyboard.type(ch);
        await page.waitForTimeout(190);
      }
    } else {
      await input.fill(firstWord);
    }
  });
  await demo.capture(
    page,
    "live-typed-path",
    `Live 3D path preview illuminated while typing "${candidates[0].word.toUpperCase()}".`,
  );

  await narrator.speakDuring(page, NARRATION.found, async () => {
    await demoClick(page, page.locator("#btn-submit"), paced, 650);
    await demoTypeAndSubmitWord(page, candidates[1].word, paced);
  });

  await expect(page.locator("#found-count")).toHaveText("2");
  await demo.capture(
    page,
    "words-found",
    "Two words scored and recorded in the Found list with live score update.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
