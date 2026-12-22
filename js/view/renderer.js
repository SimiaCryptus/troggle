/**
 * renderer.js — scene, camera, render loop, resize (§5.1). The view is a pure
 * consumer: it is told what to draw and never mutates game state.
 */

import * as THREE from 'three';
import { CubeField } from './cubes.js';
import { Effects } from './effects.js';
import { PathLine } from './pathline.js';
import { CameraControls } from './controls.js';
import { readCubePaletteFromDOM } from '../color/palette.js';

export class View {
  constructor(canvas, { reducedMotion = false } = {}) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);

    const hemi = new THREE.HemisphereLight(0xdfefff, 0x1b2430, 1.15);
    const key = new THREE.DirectionalLight(0xffffff, 1.25);
    key.position.set(4, 7, 6);
    const fill = new THREE.DirectionalLight(0x88aacc, 0.35);
    fill.position.set(-5, -3, -4);
    this.scene.add(hemi, key, fill);
    this.hemiLight = hemi;

    this.block = new THREE.Group();
    this.scene.add(this.block);

    this.pathline = new PathLine({ reducedMotion });
    this.block.add(this.pathline.group);

    this.controls = new CameraControls(this.camera, canvas, { reducedMotion });
    this.cubes = null;
    this.effects = null;
    this.themeId = null;
    this.isLight = false;

    this._v3 = new THREE.Vector3();
    this._points = [];
    this._path = [];
    this._linePeel = 0;
    this._timer = THREE.Timer ? new THREE.Timer() : null;
    this._clock = this._timer ? null : new THREE.Clock();
    this._running = false;
    this._loop = () => this._frame();

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver === 'function' && canvas.parentElement) {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(canvas.parentElement);
    }
    this._onContextLost = (e) => {
      e.preventDefault();
      this.stop();
    };
    this._onContextRestored = () => {
      this.resize();
      this.start();
    };
    canvas.addEventListener('webglcontextlost', this._onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this._onContextRestored, false);
    this.resize();
  }

  // ---------------------------------------------------------------- board

  setBoard(grid) {
    if (this.cubes) {
      this.block.remove(this.cubes.group);
      this.cubes.dispose();
    }
    const is2D = (grid.depth ?? grid.size) === 1;
    this.cubes = new CubeField(grid, { showCubes: is2D, flatTray: is2D });
    this.effects = new Effects(this.cubes, { reducedMotion: this.reducedMotion });
    this.setTheme(this.themeId || 'mainMenu', this.isLight);
    this.block.add(this.cubes.group);
    this.setPath([], null);
    this.controls.setLocked2D(is2D);
    this.controls.snap(is2D ? 'classic' : 'iso', 0);
    this.frame();
  }

  setTheme(themeId, isLight) {
    this.themeId = themeId;
    this.isLight = isLight;
    const pal = readCubePaletteFromDOM();
    if (this.effects) {
      if (pal) this.effects.setPalette(pal);
      else this.effects.setTheme(themeId, isLight);
    }
    if (this.cubes && pal) {
      this.cubes.setHaloColor(pal.halo);
    }
    if (this.pathline && this.effects) {
      this.pathline.setColor(this.effects.palette.selected);
    }
    if (this.hemiLight && pal) {
      this.hemiLight.color.set(pal.lightSky);
      this.hemiLight.groundColor.set(pal.lightGround);
      this.hemiLight.intensity = isLight ? 1.35 : 1.15;
    }
  }

  frame() {
    if (!this.cubes) return;
    const g = this.cubes.grid;
    const is2D = (g.depth ?? g.size) === 1;
    const radius = g.size * this.cubes.spacing * (is2D ? 0.62 : 0.78);
    this.controls.frame(radius);
  }

  // ------------------------------------------------------------ selection

  /**
   * @param {number[]} path
   * @param {Set<number>|null} legal
   */
  setPath(path, legal) {
    if (!this.cubes) return;
    this._path = path ?? [];
    this.effects.setFocus(this._path, legal);
    this._rebuildLine();
  }

  _rebuildLine() {
    const pts = this._points;
    pts.length = 0;
    for (const i of this._path) pts.push(this.cubes.centerOf(i, new THREE.Vector3()));
    this.pathline.setPoints(pts);
    this._linePeel = this.effects ? this.effects.peel : 0;
  }

  flash(index) {
    this.cubes?.flash(index, 1);
  }

  celebrate(path) {
    if (!path) return;
    for (const i of path) this.cubes?.flash(i, 0.7);
  }

  setCursor(index) {
    if (this.effects) this.effects.cursor = index ?? -1;
  }

  setHint(index) {
    if (this.effects) this.effects.hint = index ?? -1;
  }

  // -------------------------------------------------------------- picking

  /**
   * Cube whose *letter* is under the pointer. The cube shells are not drawn at
   * all, so only glyph pixels (plus a small snap radius) are clickable — no
   * more accidental hits on the empty space between letters. When `prefer` is
   * given (legal next cubes, path head/tail) those glyphs win, so you can
   * reach an interior letter you can see behind a front one.
   * @param {Set<number>|null} [prefer]
   * @returns {number|null}
   */
  hitTest(clientX, clientY, prefer = null) {
    if (!this.cubes) return null;
    const r = this.canvas.getBoundingClientRect();
    const idx = this.cubes.pickLetter(
      clientX - r.left,
      clientY - r.top,
      r.width,
      r.height,
      this.camera,
      prefer
    );
    return idx < 0 ? null : idx;
  }

  hitTestRay(raycaster, prefer = null) {
    if (!this.cubes || typeof this.cubes.pickRay !== 'function') return null;
    const idx = this.cubes.pickRay(raycaster, prefer);
    return idx < 0 ? null : idx;
  }

  // ----------------------------------------------------------------- loop

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = Math.max(0.1, w / h);
    this.camera.updateProjectionMatrix();
    this.frame();
  }

  start() {
    if (this._running) return;
    this._running = true;
    if (this._timer) this._timer.reset();
    else this._clock.start();
    this.renderer.setAnimationLoop(this._loop);
  }

  stop() {
    this._running = false;
    this.renderer.setAnimationLoop(null);
  }

  _frame() {
    if (this._timer) this._timer.update();
    const dt = Math.min(0.05, this._timer ? this._timer.getDelta() : this._clock.getDelta());
    if (!this.xrActive) this.controls.update(dt);
    if (this.xrUpdater) this.xrUpdater(dt);
    if (this.cubes) this.cubes.setViewDistance(this.camera.position.length());
    if (this.effects) this.effects.update(dt);
    // The tube follows the cubes while (and only while) the peel is moving.
    if (
      this._path.length > 1 &&
      this.effects &&
      Math.abs(this.effects.peel - this._linePeel) > 1e-4
    ) {
      this._rebuildLine();
    }
    this.pathline.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.stop();
    window.removeEventListener('resize', this._onResize);
    this._ro?.disconnect();
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored, false);
    this.controls.dispose();
    this.pathline.dispose();
    this.cubes?.dispose();
    this.renderer.dispose();
  }
}

export default View;
