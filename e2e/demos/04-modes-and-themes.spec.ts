import { test, expect } from "@playwright/test";
import {
  demoClick,
  demoOrbit,
  demoSelect,
  demoSetPeel,
  installDemoCursor,
  loadSeededBoard,
  setupEpisode,
  showIntroSplash,
  showOutroSplash,
  waitForPlaying,
  type EpisodeContext,
} from "../fixtures/demoHarness";

const NARRATION = {
  intro:
    "Open the settings lobby to tailor Troggle to any skill level, from compact three cubed sprints to massive six cubed puzzles.",
  configure:
    "Let us step up to a five by five by five cube with edge adjacency, restricting paths to eighteen neighbours for a sharper spatial challenge.",
  bigCube:
    "With one hundred twenty five letters in play, peeling the outer shell reveals the hidden interior core where deep bonus words live.",
  themes:
    "Troggle also ships with curated OKLCH themes. Tap the palette button to repaint the interface, three dimensional lighting, and glyph colors instantaneously.",
  closing:
    "Pick your size, share a Daily Cube seed with friends, and enjoy Boggle in three dimensions.",
} as const;

let ep: EpisodeContext | undefined;
let rawVideoPath: string | undefined;
let passed = false;

test.beforeAll(async () => {
  ep = await setupEpisode({
    slug: "04-modes-and-themes",
    title: "Episode 4 — Cube Sizes, Adjacency & Themes",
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

test("Episode 4: Configure 5³ cube, adjacency modes, and cycle OKLCH themes", async ({
  page,
}) => {
  if (!ep) throw new Error("Episode context not initialized");
  const { demo, narrator, appUrl } = ep;
  const paced = narrator.enabled;

  narrator.start();
  await installDemoCursor(page, paced);

  await showIntroSplash(page, narrator, {
    badge: "Episode 4",
    title: "Cube Sizes, Adjacency & Themes",
    subtitle:
      "Scale up to 5³ and 6³ blocks, tune adjacency rules, and cycle ThemeCAD OKLCH color palettes.",
    commands: ["3³–6³ Cubes", "Edge Adjacency", "OKLCH Themes"],
  });

  await page.goto(appUrl);
  await loadSeededBoard(page, {
    size: 4,
    adjacency: "corner",
    seed: 0x8f31c2ab,
  });

  await narrator.speakDuring(page, NARRATION.intro, async () => {
    await demoClick(page, page.locator("#btn-menu"), paced, 500);
    await expect(page.locator("#lobby")).toBeVisible();
  });
  await demo.capture(
    page,
    "lobby-settings",
    "Lobby dialog with size, adjacency, duration, theme, seed, and Daily Cube controls.",
  );

  await narrator.speakDuring(page, NARRATION.configure, async () => {
    await demoSelect(page, page.locator("#set-size"), "5", paced, 400);
    await demoSelect(page, page.locator("#set-adjacency"), "edge", paced, 400);
    await demoClick(page, page.locator("#btn-play"), paced, 300);
    await waitForPlaying(page, { expectedSize: 5 });
  });
  await expect(page.locator("#title")).toContainText("5³");

  await narrator.speakDuring(page, NARRATION.bigCube, async () => {
    await demoSetPeel(page, 55, paced, 350);
    await demoOrbit(page, -140, -45, paced);
  });
  await demo.capture(
    page,
    "five-cubed-peeled",
    "5³ cube (125 letters) with edge adjacency peeled to 55% to expose interior letters.",
  );

  await narrator.speakDuring(page, NARRATION.themes, async () => {
    const themeBtn = page.locator("#btn-theme");
    // Cycle through themes: system -> dark -> light -> midnight -> synthwave
    for (let i = 0; i < 4; i++) {
      await demoClick(page, themeBtn, paced, 650);
    }
  });
  await demo.capture(
    page,
    "synthwave-theme",
    "Synthwave 80s theme repainting the HUD, 3D lighting, and glyph colors.",
  );

  // Cycle once more to Nordic Forest for a crisp final look
  await demoClick(page, page.locator("#btn-theme"), paced, 500);
  await demo.capture(
    page,
    "forest-theme",
    "Nordic Forest theme with earthy moss greens and warm amber accents.",
  );

  await narrator.say(page, NARRATION.closing);
  await showOutroSplash(page, narrator);
});
