import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoClickWordPath,
  demoSetPeel,
  installDemoCursor,
  loadSeededBoard,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "The hardest part of three dimensional Boggle is seeing what is hidden inside the block. Troggle solves this with a peel slider and smart dimming.",
  peel:
    "Slide peel outward to expand the outer shell away from the core, opening clear sightlines to interior letters.",
  clickPath:
    "Now click letters directly in three dimensional space. Each tap dims out every illegal cube and lights up only valid adjacent neighbours.",
  hint:
    "If you get stuck, press hint to flash the starting letter of an unfound word right inside the cube.",
  closing:
    "Peeling, direct clicking, and contextual hints turn a dense letter block into an approachable spatial puzzle.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "02-peel-and-click",
    title: "Episode 2 — Peeling Layers & Clicking Paths",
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

test("Episode 2: Peel layers apart, click 3D letter paths, and use hints", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 2",
    title: "Peeling Layers & Clicking Paths",
    subtitle:
      "Expand the cube with the peel slider, tap 3D letters with neighbour dimming, and spotlight hints.",
    commands: ["Peel Slider", "Click 3D Path", "Hint Spotlight"],
  });

  await page.goto(appUrl);
  await loadSeededBoard(page, {
    size: 4,
    adjacency: "corner",
    seed: 0x8f31c2ab,
  });
  await expect(page.locator("#peel-slider")).toBeVisible();

  await narrator.say(page, NARRATION.intro);

  await narrator.speakDuring(page, NARRATION.peel, async () => {
    await demoSetPeel(page, 65, paced, 400);
  });
  await expect(page.locator("#peel-label")).toContainText("65%");
  await demo.capture(
    page,
    "peeled-cube",
    "Cube peeled to 65%, separating layers so interior letters are clearly visible.",
  );

  let clickedWord: string | null = null;
  await narrator.speakDuring(page, NARRATION.clickPath, async () => {
    await demoSetPeel(page, 25, paced, 300);
    clickedWord = await demoClickWordPath(page, paced);
  });
  expect(clickedWord).toBeTruthy();
  await expect(page.locator("#found-count")).toHaveText("1");
  await demo.capture(
    page,
    "clicked-word-scored",
    `Word "${clickedWord?.toUpperCase()}" traced by clicking 3D cubes directly and submitted.`,
  );

  await narrator.speakDuring(page, NARRATION.hint, async () => {
    await demoClick(page, page.locator("#btn-hint"), paced, 700);
  });
  await demo.capture(
    page,
    "hint-spotlight",
    "Hint button spotlights and flashes the starting letter of an unfound word with a toast banner.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
