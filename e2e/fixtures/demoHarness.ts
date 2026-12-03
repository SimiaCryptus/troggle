import { existsSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import type { Page } from "@playwright/test";
import { DemoReport } from "../demoReport";
import { DemoNarrator } from "../narrator";
import { createSplashHelpers } from "./splash";
import { demoClick, demoSelect, demoType, installDemoCursor } from "./uiMotion";

export { demoClick, demoSelect, demoType, installDemoCursor };

const PROJECT_NAME = "Troggle";
const REPO_ROOT = path.resolve(import.meta.dirname, "..", "..");
const E2E_ROOT = path.resolve(import.meta.dirname, "..");
const THREE_DIR = path.join(E2E_ROOT, "node_modules", "three");

export const DEMO_ROOT = path.join(REPO_ROOT, "demo");
export const SERIES_DIR = path.join(DEMO_ROOT, "series");
const TOKENS_CSS_PATH = path.join(REPO_ROOT, "css", "themes.css");

const splash = createSplashHelpers({
  brandLabel: "Troggle · Tridimensional Boggle",
  repoUrl: "https://games.cognotik.com/games/troggle/index.html",
  installCmd: "npx serve games/troggle",
  tokensCssPath: TOKENS_CSS_PATH,
});

export const { showIntroSplash, showOutroSplash } = splash;

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

interface LocalServer {
  url: string;
  stop: () => Promise<void>;
}

async function startTroggleServer(): Promise<LocalServer> {
  const hasLocalThree = existsSync(
    path.join(THREE_DIR, "build", "three.module.js"),
  );

  const server = http.createServer((req, res) => {
    const rawUrl = req.url ?? "/";
    const pathname = decodeURIComponent(rawUrl.split("?")[0] || "/");

    let filePath: string;
    if (hasLocalThree && pathname.startsWith("/__vendor/three/")) {
      const rel = pathname.slice("/__vendor/three/".length);
      filePath = path.resolve(THREE_DIR, rel);
      if (!filePath.startsWith(THREE_DIR)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
    } else {
      const rel =
        pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      filePath = path.resolve(REPO_ROOT, rel);
      if (!filePath.startsWith(REPO_ROOT)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }
    }

    if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";

    if (hasLocalThree && filePath === path.join(REPO_ROOT, "index.html")) {
      const html = readFileSync(filePath, "utf8").replaceAll(
        "https://unpkg.com/three@0.166.1/",
        "/__vendor/three/",
      );
      res.writeHead(200, {
        "Content-Type": contentType,
        "Cache-Control": "no-store",
      });
      res.end(html);
      return;
    }

    res.writeHead(200, {
      "Content-Type": contentType,
      "Cache-Control": "no-store",
    });
    res.end(readFileSync(filePath));
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    throw new Error("Failed to bind local Troggle server");
  }
  const url = `http://127.0.0.1:${addr.port}/`;
  return {
    url,
    stop: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

export interface EpisodeContext {
  slug: string;
  title: string;
  appUrl: string;
  demo: DemoReport;
  narrator: DemoNarrator;
  stopAll: (passed: boolean, rawVideoPath?: string) => Promise<void>;
}

export async function setupEpisode(options: {
  slug: string;
  title: string;
  narrationLines: readonly string[];
}): Promise<EpisodeContext> {
  const episodeDir = path.join(SERIES_DIR, options.slug);
  const demo = new DemoReport({
    demoDir: episodeDir,
    demoRoot: DEMO_ROOT,
    title: options.title,
    projectName: PROJECT_NAME,
    tokensCssPath: TOKENS_CSS_PATH,
  });
  const narrator = new DemoNarrator();

  demo.init();
  await narrator.prerender(options.narrationLines);

  if (process.env.DEMO_THEME?.trim()) {
    demo.setTheme(process.env.DEMO_THEME.trim());
  } else {
    demo.setTheme("dark");
  }

  const server = await startTroggleServer();

  return {
    slug: options.slug,
    title: options.title,
    appUrl: server.url,
    demo,
    narrator,
    stopAll: async (passed: boolean, rawVideoPath?: string) => {
      try {
        if (passed && narrator.enabled && rawVideoPath) {
          const composed = narrator.composeVideo(
            rawVideoPath,
            demo.demoDir,
            "video",
          );
          demo.setVideo({
            videoRelPath: path.basename(composed.videoPath),
            srtRelPath: path.basename(composed.srtPath),
            vttRelPath: path.basename(composed.vttPath),
            ttsProvider: composed.provider,
            durationSec: composed.durationSec,
            cueCount: composed.cueCount,
          });
        }
      } finally {
        narrator.cleanup();
        demo.write();
        await server.stop();
      }
    },
  };
}

/** Wait until Troggle has built its board, finished countdown, and entered PLAYING state. */
export async function waitForPlaying(
  page: Page,
  options: { expectedSize?: number; timeout?: number } = {},
): Promise<void> {
  const { expectedSize, timeout = 30_000 } = options;
  await page.waitForFunction(
    (size) => {
      const t = (window as any).troggle;
      if (
        !t?.board?.grid ||
        !t?.board?.words ||
        !t?.view?.cubes ||
        t?.game?.state !== "playing"
      ) {
        return false;
      }
      if (size !== undefined && t.board.size !== size) {
        return false;
      }
      const countdown = document.getElementById("overlay-countdown");
      if (countdown && !countdown.classList.contains("hidden")) {
        return false;
      }
      return true;
    },
    expectedSize,
    { timeout },
  );
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

/** Load a deterministic seeded board and wait until it is playable. */
export async function loadSeededBoard(
  page: Page,
  opts: { size?: number; adjacency?: "corner" | "edge" | "face"; seed: number },
): Promise<void> {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForFunction(() => Boolean((window as any).troggle?.newRound), undefined, {
    timeout: 20_000,
  });
  await page.evaluate(async (o) => {
    await (window as any).troggle.newRound(o);
  }, opts);
  await waitForPlaying(page, { expectedSize: opts.size });
}

/** Wait until camera tweens and inertia have settled. */
export async function waitForCameraSettled(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const cam = (window as any).troggle?.view?.camera;
        if (!cam) return resolve();
        let prevX = cam.position.x;
        let prevY = cam.position.y;
        let prevZ = cam.position.z;
        let stableFrames = 0;
        const start = performance.now();
        const tick = () => {
          const dx = cam.position.x - prevX;
          const dy = cam.position.y - prevY;
          const dz = cam.position.z - prevZ;
          prevX = cam.position.x;
          prevY = cam.position.y;
          prevZ = cam.position.z;
          if (dx * dx + dy * dy + dz * dz < 1e-4) {
            stableFrames++;
          } else {
            stableFrames = 0;
          }
          if (stableFrames >= 3 || performance.now() - start > 1400) {
            resolve();
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );
}

/** Smoothly drags the 3D canvas to orbit the cube. */
export async function demoOrbit(
  page: Page,
  dx: number,
  dy: number,
  paced: boolean,
): Promise<void> {
  const box = await page.locator("#board").boundingBox();
  const startX = box ? Math.round(box.x + box.width * 0.5) : 720;
  const startY = box ? Math.round(box.y + box.height * 0.45) : 420;
  const steps = paced ? 24 : 4;

  await page.mouse.move(startX, startY);
  if (paced) {
    await page.evaluate(
      ([x, y]) => (window as any).__demoCursorMove?.(x, y),
      [startX, startY],
    );
    await page.waitForTimeout(160);
  }
  await page.mouse.down({ button: "left" });
  for (let i = 1; i <= steps; i++) {
    const nx = Math.round(startX + (dx * i) / steps);
    const ny = Math.round(startY + (dy * i) / steps);
    await page.mouse.move(nx, ny);
    if (paced) {
      await page.evaluate(
        ([x, y]) => (window as any).__demoCursorMove?.(x, y),
        [nx, ny],
      );
      await page.waitForTimeout(22);
    }
  }
  await page.mouse.up({ button: "left" });
  await waitForCameraSettled(page);
  if (paced) await page.waitForTimeout(200);
}

/** Smoothly animates the peel slider to a percentage (0–100). */
export async function demoSetPeel(
  page: Page,
  targetPct: number,
  paced: boolean,
  postDelayMs = 450,
): Promise<void> {
  const loc = page.locator("#peel-slider");
  const currentPct = await loc.evaluate((el) => Number((el as HTMLInputElement).value));
  const box = await loc.boundingBox();

  if (paced && box) {
    const startX = Math.round(box.x + (currentPct / 100) * box.width);
    const cy = Math.round(box.y + box.height / 2);
    await page.evaluate(
      ([x, y]) => (window as any).__demoCursorMove?.(x, y),
      [startX, cy],
    );
    await page.waitForTimeout(220);

    const steps = 16;
    for (let i = 1; i <= steps; i++) {
      const v = Math.round(currentPct + ((targetPct - currentPct) * i) / steps);
      const cx = Math.round(box.x + (v / 100) * box.width);
      await page.evaluate(
        ([x, y]) => (window as any).__demoCursorMove?.(x, y),
        [cx, cy],
      );
      await loc.evaluate((el, val) => {
        const input = el as HTMLInputElement;
        input.value = String(val);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }, v);
      await page.waitForTimeout(30);
    }
    await loc.evaluate((el, val) => {
      const input = el as HTMLInputElement;
      input.value = String(val);
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, targetPct);
    await page.waitForTimeout(postDelayMs);
  } else {
    await loc.evaluate((el, val) => {
      const input = el as HTMLInputElement;
      input.value = String(val);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }, targetPct);
  }
}

export interface BoardWordCandidate {
  word: string;
  path: number[];
  layers: number;
  isVolumetric: boolean;
  totalScore: number;
}

/**
 * Inspects the solved board dictionary and returns unfound words matching criteria,
 * sorted by score descending (or length descending).
 */
export async function pickBoardWords(
  page: Page,
  options: {
    minLen?: number;
    maxLen?: number;
    requireVolumetric?: boolean;
    requireMultiLayer?: boolean;
    limit?: number;
  } = {},
): Promise<BoardWordCandidate[]> {
  return page.evaluate((opts) => {
    const t = (window as any).troggle;
    if (!t?.board?.words || !t?.board?.grid || !t?.game) return [];
    const grid = t.board.grid;
    const found: Map<string, unknown> = t.game.found;
    const out: Array<{
      word: string;
      path: number[];
      layers: number;
      isVolumetric: boolean;
      totalScore: number;
    }> = [];

    for (const [word, entry] of t.board.words.entries()) {
      if (found.has(word)) continue;
      if (opts.minLen && word.length < opts.minLen) continue;
      if (opts.maxLen && word.length > opts.maxLen) continue;
      const path: number[] = entry.path ?? [];
      if (path.length === 0) continue;
      const m = grid.pathMetrics(path);
      if (opts.requireVolumetric && !m.isVolumetric) continue;
      if (opts.requireMultiLayer && m.layers < 2) continue;
      const totalScore = entry.score?.total ?? word.length + (m.isVolumetric ? 3 : 0);
      out.push({
        word,
        path,
        layers: m.layers,
        isVolumetric: Boolean(m.isVolumetric),
        totalScore,
      });
    }

    out.sort((a, b) => b.totalScore - a.totalScore || b.word.length - a.word.length);
    return out.slice(0, opts.limit ?? 10);
  }, options);
}

/**
 * Types a word into #word-input letter by letter so the 3D cube lights up the
 * live path preview, then clicks #btn-submit to score it.
 */
export async function demoTypeAndSubmitWord(
  page: Page,
  word: string,
  paced: boolean,
): Promise<void> {
  const input = page.locator("#word-input");
  await demoClick(page, input, paced, paced ? 200 : 0);
  await input.fill("");
  if (paced) {
    for (const ch of word) {
      await page.keyboard.type(ch);
      await page.waitForTimeout(160);
    }
    await page.waitForTimeout(550);
  } else {
    await input.fill(word);
  }
  await demoClick(page, page.locator("#btn-submit"), paced, paced ? 650 : 0);
}

/**
 * Projects a cube index to canvas screen coordinates and clicks it with the demo cursor.
 */
export async function demoClickCubeIndex(
  page: Page,
  cubeIdx: number,
  paced: boolean,
  postDelayMs = 450,
): Promise<boolean> {
  const pt = await page.evaluate((idx) => {
    const t = (window as any).troggle;
    const view = t?.view;
    if (!view?.cubes || !view?.camera || !view?.canvas) return null;
    const camera = view.camera;
    camera.updateMatrixWorld(true);
    const v = view.cubes.centerOf(idx);
    const p = v.clone().project(camera);
    if (p.z < -1 || p.z > 1) return null;
    const rect = view.canvas.getBoundingClientRect();
    const x = Math.round(rect.left + ((p.x + 1) / 2) * rect.width);
    const y = Math.round(rect.top + ((-p.y + 1) / 2) * rect.height);
    return { x, y };
  }, cubeIdx);

  if (!pt) return false;

  if (paced) {
    await page.evaluate(
      ([cx, cy]) => (window as any).__demoCursorMove?.(cx, cy),
      [pt.x, pt.y],
    );
    await page.mouse.move(pt.x, pt.y, { steps: 10 });
    await page.waitForTimeout(240);
    await page.evaluate(
      ([cx, cy]) => (window as any).__demoCursorClick?.(cx, cy),
      [pt.x, pt.y],
    );
  }
  await page.mouse.click(pt.x, pt.y);
  if (paced) await page.waitForTimeout(postDelayMs);
  return true;
}

/**
 * Finds an unfound word whose first cube is directly hit-testable at its projected
 * screen coordinates, then clicks each cube in the path in sequence and submits.
 */
export async function demoClickWordPath(
  page: Page,
  paced: boolean,
): Promise<string | null> {
  const candidate = await page.evaluate(() => {
    const t = (window as any).troggle;
    if (!t?.board?.words || !t?.view?.cubes || !t?.view?.camera) return null;
    const { view, board, game } = t;
    const camera = view.camera;
    camera.updateMatrixWorld(true);
    const rect = view.canvas.getBoundingClientRect();

    const entries = [...board.words.entries()]
      .filter(([w]) => !game.found.has(w) && w.length >= 4 && w.length <= 5)
      .sort((a, b) => b[0].length - a[0].length);

    for (const [word, entry] of entries) {
      const path: number[] = entry.path;
      if (!path || path.length < 4) continue;
      // Check that the first letter is directly clickable without occlusion
      const v0 = view.cubes.centerOf(path[0]).clone().project(camera);
      if (v0.z < -1 || v0.z > 1) continue;
      const sx0 = rect.left + ((v0.x + 1) / 2) * rect.width;
      const sy0 = rect.top + ((-v0.y + 1) / 2) * rect.height;
      if (sx0 < rect.left + 80 || sx0 > rect.right - 80 || sy0 < rect.top + 60 || sy0 > rect.bottom - 120) {
        continue;
      }
      const hit0 = view.hitTest(sx0, sy0, null);
      if (hit0 !== path[0]) continue;
      return { word, path };
    }
    return null;
  });

  if (!candidate) return null;

  for (let i = 0; i < candidate.path.length; i++) {
    const idx = candidate.path[i];
    await demoClickCubeIndex(page, idx, paced, paced ? 480 : 30);
    // Ensure the click registered even if another glyph slightly overlapped
    await page.evaluate(
      ([targetIdx, expectedLen]) => {
        const t = (window as any).troggle;
        const chipsCount = document.querySelectorAll("#chips .chip").length;
        if (chipsCount < expectedLen) {
          t?.view?.controls?.hooks?.onTap?.(targetIdx);
        }
      },
      [idx, i + 1] as const,
    );
  }

  if (paced) await page.waitForTimeout(400);
  await demoClick(page, page.locator("#btn-submit"), paced, paced ? 650 : 50);
  return candidate.word;
}
