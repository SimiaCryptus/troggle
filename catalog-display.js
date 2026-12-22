/**
 * games/troggle/catalog-display.js
 * Custom 3D catalog backdrop for Troggle:
 * A slowly rotating peeled 3×3×3 3D letter cube lattice with a glowing
 * 3D word-path laser connecting adjacent letter dice.
 */

function makeDieFace(THREE, letter, accentHex) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = 'rgba(14, 22, 42, 0.88)';
  ctx.fillRect(0, 0, 96, 96);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 88, 88);
  ctx.fillStyle = '#eef6ff';
  ctx.font = '800 52px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 48, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCatalogDisplay({ THREE, group, accentColor }) {
  const accentHex = `#${accentColor.getHexString()}`;
  const LETTERS = 'TROGGLEWORDCUBEPLAYHEXMINDF';
  const cubeHolder = new THREE.Group();
  cubeHolder.position.set(0, 3.3, -7.2);
  group.add(cubeHolder);

  const dieGeo = new THREE.BoxGeometry(0.68, 0.68, 0.68);
  const dice = [];
  let idx = 0;
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        const tex = makeDieFace(THREE, LETTERS[idx % LETTERS.length], accentHex);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0.78,
        });
        const m = new THREE.Mesh(dieGeo, mat);
        m.userData = { gx: x, gy: y, gz: z };
        cubeHolder.add(m);
        dice.push(m);
        idx++;
      }
    }
  }

  // Glowing 3D word-path laser weaving through 6 connected dice
  const pathIndices = [0, 1, 4, 13, 14, 23];
  const linePts = pathIndices.map(() => new THREE.Vector3());
  const lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xffd166 });
  const pathLine = new THREE.Line(lineGeo, lineMat);
  cubeHolder.add(pathLine);

  return {
    update(dt, t) {
      cubeHolder.rotation.y = t * 0.32;
      cubeHolder.rotation.x = Math.sin(t * 0.25) * 0.28;
      // Gently breathe / peel the cube layers apart and back together
      const peel = 1.45 + Math.sin(t * 0.8) * 0.55;
      for (const d of dice) {
        d.position.set(d.userData.gx * peel, d.userData.gy * peel, d.userData.gz * peel);
      }
      const posAttr = lineGeo.attributes.position;
      pathIndices.forEach((di, pi) => {
        const p = dice[di].position;
        posAttr.setXYZ(pi, p.x, p.y, p.z);
      });
      posAttr.needsUpdate = true;
    },
  };
}
