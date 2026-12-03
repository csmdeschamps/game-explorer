'use strict';
// ============================================================
// World generation: heightfield, rivers, lakes, landmark sites,
// flora placement and procedural place names. Fully seeded.
// Layout: sea + sunset to the WEST (-x), mountains wrap N/E/S,
// a river winds from the eastern foothills through lakes to the
// sea beside the castle-town promontory. Camp on a forest hill.
// ============================================================
W.genWorld = seedStr => {
  const seed = W.hash(seedStr), R = W.rng(seed), N = W.makeNoise(seed), N2 = W.makeNoise(seed ^ 0x5bd1e995);
  const HS = 800, RES = 320, CELL = HS * 2 / RES;
  const world = { seed: seedStr, HS, RES, CELL, noise: N, noise2: N2, places: [], sites: [] };

  // ---------- names ----------
  const SY1 = ['Ael', 'Thal', 'Sil', 'Mar', 'Eth', 'Lor', 'Quel', 'Ara', 'Nym', 'Cael', 'Ith', 'Fae', 'Ely', 'Vael', 'Sor', 'Ilu', 'Myr', 'Ori', 'Wyn', 'Ser'];
  const SY2 = ['in', 'an', 'ith', 'ae', 'or', 'ien', 'ar', 'el', 'is', 'ion', 'ea', 'yr', 'un', 'ia'];
  const SY3 = ['dor', 'wen', 'thas', 'mir', 'lith', 'nor', 'riel', 'sar', 'dal', 'vane', 'loth', 'mere', 'rion', 'thil', 'drel'];
  const pick = a => a[R() * a.length | 0];
  const name = () => pick(SY1) + (R() < 0.6 ? pick(SY2) : '') + pick(SY3);
  const ADJ = ['Whispering', 'Silver', 'Forgotten', 'Moonlit', 'Endless', 'Sleeping', 'Starlit', 'Echoing', 'Verdant', 'Hollow'];
  world.name = name;

  // ---------- macro layout ----------
  const C = [-300, 0];
  const coastX = z => -470 + N.fbm(z * 0.004, 7.7, 4) * 110;

  // River: meander from eastern foothills to the sea
  const a0 = (R() - 0.5) * 1.6; // angle of source around east
  const src = [C[0] + Math.cos(a0) * 640, C[1] + Math.sin(a0) * 560];
  const mouthZ = (R() - 0.5) * 500, mouth = [coastX(mouthZ) - 40, mouthZ];
  const river = [];
  const RN = 60;
  for (let i = 0; i <= RN; i++) {
    const t = i / RN, bx = W.lerp(src[0], mouth[0], t), bz = W.lerp(src[1], mouth[1], t);
    const dx = mouth[0] - src[0], dz = mouth[1] - src[1], L = Math.hypot(dx, dz);
    const px = -dz / L, pz = dx / L, m = N2.fbm(t * 2.2, 3.3, 3) * 260 * Math.sin(t * Math.PI);
    river.push([bx + px * m, bz + pz * m, t]);
  }
  world.river = river;
  const riverDist = (x, z) => { // returns [dist, t]
    let best = 1e9, bt = 0;
    for (let i = 0; i < river.length - 1; i++) {
      const a = river[i], b = river[i + 1], ex = b[0] - a[0], ez = b[1] - a[1];
      const u = W.clamp(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez), 0, 1);
      const qx = a[0] + ex * u - x, qz = a[1] + ez * u - z, d = qx * qx + qz * qz;
      if (d < best) { best = d; bt = W.lerp(a[2], b[2], u); }
    }
    return [Math.sqrt(best), bt];
  };

  // Lakes: one at the source, one or two along the river, one free
  const lakes = [];
  const onRiver = t => { const i = Math.round(t * RN); return river[i]; };
  lakes.push({ x: src[0] - 30, z: src[1], r: 70 + R() * 30 });
  const lt = 0.35 + R() * 0.25, lp = onRiver(lt); lakes.push({ x: lp[0], z: lp[1], r: 80 + R() * 50 });
  if (R() < 0.7) { const p = onRiver(0.75 + R() * 0.1); lakes.push({ x: p[0], z: p[1], r: 50 + R() * 30 }); }
  for (const l of lakes) l.ph = R() * 9;
  world.lakes = lakes;

  // Castle-town promontory beside the river mouth
  const cz = W.clamp(mouthZ + (R() < 0.5 ? -1 : 1) * (130 + R() * 60), -520, 520);
  const castle = { x: coastX(cz) + 10, z: cz, y: 44, r: 95 };
  world.castle = castle;

  const hBase = (x, z) => {
    let h = 16 + N.fbm(x * 0.0024, z * 0.0024, 5) * 40 + N2.fbm(x * 0.012, z * 0.012, 3) * 6;
    const r = Math.hypot(x - C[0], (z - C[1]) * 1.1);
    const m = W.smooth(520, 950, r + N.n2(x * 0.003, z * 0.003) * 120);
    h += m * (N.ridge(x * 0.0032, z * 0.0032, 5) * 430 + 50);
    // lakes
    for (const l of lakes) {
      const d = Math.hypot(x - l.x, z - l.z), ang = Math.atan2(z - l.z, x - l.x);
      const rr = l.r * (1 + 0.28 * Math.sin(ang * 3 + l.ph) + 0.12 * Math.sin(ang * 5 + l.ph * 2));
      h = W.lerp(-7 + d / rr * 4, h, W.smooth(rr * 0.85, rr * 1.9 + Math.max(h, 0) * 0.4, d));
    }
    // river
    const [rd, rt] = riverDist(x, z), w = 6 + rt * 12;
    h = W.lerp(-3.2 - rt * 1.5, h, W.smooth(w * 0.6, w * 3.2 + Math.max(h, 0) * 0.55, rd));
    // coast
    const cx = coastX(z), s = W.smooth(cx + 60, cx - 90, x);
    h = W.lerp(h, -42, s);
    // castle promontory (plateau + steep cliffs)
    const dc = Math.hypot(x - castle.x, z - castle.z);
    h = W.lerp(h, castle.y + (1 - dc / castle.r) * 10, W.smooth(castle.r * 1.25, castle.r * 0.7, dc));
    return h;
  };

  // ---------- site placement ----------
  const slopeAt = (x, z) => { const e = 4; return Math.hypot(hBase(x + e, z) - hBase(x - e, z), hBase(x, z + e) - hBase(x, z - e)) / (2 * e); };
  // Camp: best viewpoint hill east of centre
  let camp = null, best = -1e9;
  for (let i = 0; i < 260; i++) {
    const x = 60 + R() * 300, z = (R() - 0.5) * 500, h = hBase(x, z);
    if (h < 22 || h > 140) continue;
    const s = slopeAt(x, z), [rd] = riverDist(x, z);
    if (rd < 60) continue;
    const score = h * 0.6 - s * 120 - Math.abs(z) * 0.05 + R() * 10;
    if (score > best) { best = score; camp = { x, z }; }
  }
  if (!camp) camp = { x: 200, z: 0 };
  camp.r = 16; world.camp = camp;

  const sites = world.sites, far = (x, z, list, d) => list.every(s => Math.hypot(s.x - x, s.z - z) > d);
  const kinds = ['library', 'music', 'shrine', 'library', 'music', 'shrine', 'library', 'shrine', 'music', 'library', 'shrine', 'music'];
  const creatures = ['stag', 'owl', 'tortoise', 'whale', 'fox'];
  let ci = R() * 5 | 0;
  for (const kind of kinds) {
    for (let tries = 0; tries < 400; tries++) {
      const x = (R() - 0.5) * 1400, z = (R() - 0.5) * 1400, h = hBase(x, z);
      if (h < 4 || h > 170 || slopeAt(x, z) > 0.45) continue;
      if (Math.hypot(x - camp.x, z - camp.z) < 90 || Math.hypot(x - castle.x, z - castle.z) < 170) continue;
      if (!far(x, z, sites, 130)) continue;
      const s = { kind, x, z, y: h, r: kind === 'library' ? 30 : kind === 'music' ? 26 : 20, rot: R() * Math.PI * 2 };
      if (kind === 'shrine') s.creature = creatures[ci++ % creatures.length];
      sites.push(s); break;
    }
  }
  // Flatten target heights for sites
  const flats = [{ x: camp.x, z: camp.z, r: camp.r, y: hBase(camp.x, camp.z) }, ...sites.map(s => ({ x: s.x, z: s.z, r: s.r, y: s.y }))];
  camp.y = flats[0].y;
  const H0 = (x, z) => {
    let h = hBase(x, z);
    for (const f of flats) { const d = Math.hypot(x - f.x, z - f.z); if (d < f.r * 2.2) h = W.lerp(f.y, h, W.smooth(f.r * 0.9, f.r * 2.2, d)); }
    return h;
  };

  // ---------- heightmap ----------
  const S = RES + 1, hm = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) hm[j * S + i] = H0(-HS + i * CELL, -HS + j * CELL);
  world.hm = hm; world.S = S;
  const H = world.H = (x, z) => {
    const fx = W.clamp((x + HS) / CELL, 0, RES - 1e-4), fz = W.clamp((z + HS) / CELL, 0, RES - 1e-4);
    const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, k = j * S + i;
    // match the triangle split used by the terrain mesh
    if (u + v < 1) return hm[k] + (hm[k + 1] - hm[k]) * u + (hm[k + S] - hm[k]) * v;
    return hm[k + S + 1] + (hm[k + S] - hm[k + S + 1]) * (1 - u) + (hm[k + 1] - hm[k + S + 1]) * (1 - v);
  };
  world.normal = (x, z) => { const e = CELL; return W.norm([H(x - e, z) - H(x + e, z), 2 * e, H(x, z - e) - H(x, z + e)]); };
  world.riverDist = riverDist;
  world.isWater = (x, z) => H(x, z) < 0;
  for (const s of sites) s.y = H(s.x, s.z);
  castle.y = H(castle.x, castle.z);

  // ---------- places (for discovery) ----------
  const P = world.places;
  P.push({ name: 'Your Camp', kind: 'camp', x: camp.x, z: camp.z, r: 30, found: true });
  const town = name(); castle.name = town;
  P.push({ name: `${town}, the Lantern City`, kind: 'castle', x: castle.x, z: castle.z, r: 140 });
  const CRE = { stag: 'Great Stag', owl: 'Moon Owl', tortoise: 'Stone Tortoise', whale: 'Sky Whale', fox: 'Fox of Nine Lights' };
  for (const s of sites) {
    const n = name();
    s.name = s.kind === 'library' ? pick([`The Library of ${n}`, `Archive of ${n}`, `${n}'s Lost Scriptorium`])
      : s.kind === 'music' ? pick([`Hall of ${pick(ADJ)} Song`, `The ${n} Conservatory`, `Amphitheatre of ${n}`])
        : `Shrine of the ${CRE[s.creature]}`;
    P.push({ name: s.name, kind: s.kind, x: s.x, z: s.z, r: s.r + 25, site: s });
  }
  lakes.forEach((l, i) => { l.name = pick(['Lake ', 'Mere of ', 'Mirror of ']) + name(); P.push({ name: l.name, kind: 'lake', x: l.x, z: l.z, r: l.r + 30 }); });
  world.riverName = `The ${name()} River`;
  const rm = river[RN >> 1]; P.push({ name: world.riverName, kind: 'river', x: rm[0], z: rm[1], r: 60 });

  // ---------- flora ----------
  const flora = world.flora = { conifer: [], broad: [], elder: [], bush: [], rock: [], flower: [] };
  const blocked = (x, z, pad) => {
    if (Math.hypot(x - camp.x, z - camp.z) < camp.r + pad) return true;
    if (Math.hypot(x - castle.x, z - castle.z) < castle.r * 1.1 + pad) return true;
    for (const s of sites) if (Math.hypot(x - s.x, z - s.z) < s.r * 0.9 + pad) return true;
    return false;
  };
  const step = 10;
  for (let z = -HS + 5; z < HS - 5; z += step) for (let x = -HS + 5; x < HS - 5; x += step) {
    const px = x + (R() - 0.5) * step * 0.95, pz = z + (R() - 0.5) * step * 0.95, h = H(px, pz);
    if (h < 1.2) continue;
    const n = world.normal(px, pz), slope = 1 - n[1];
    const forest = N2.fbm(px * 0.004, pz * 0.004, 3) + 0.25 - h * 0.0016 + 0.5 * W.smooth(160, 30, Math.hypot(px - camp.x, pz - camp.z));
    const r = R(), yaw = R() * 6.283;
    if (slope < 0.22 && !blocked(px, pz, 4) && r < W.smooth(0.05, 0.45, forest) * 0.85 && h < 300) {
      const sc = 0.8 + R() * 0.7, alt = h > 120 || N.n2(px * 0.01, pz * 0.01) > 0.35;
      const tint = [0.85 + R() * 0.3, 0.85 + R() * 0.3, 0.85 + R() * 0.3];
      if (R() < 0.012 && h < 120) flora.elder.push({ x: px, y: h, z: pz, yaw, scale: 1.3 + R() * 0.6, tint });
      else (alt ? flora.conifer : flora.broad).push({ x: px, y: h - 0.3, z: pz, yaw, scale: sc, tint });
    } else if (slope < 0.35 && !blocked(px, pz, 1) && r < 0.32 && h < 220) {
      flora.bush.push({ x: px, y: h - 0.2, z: pz, yaw, scale: 0.6 + R() * 0.8, tint: [0.8 + R() * 0.4, 0.85 + R() * 0.3, 0.8 + R() * 0.3] });
      if (R() < 0.6) for (let k = 0; k < 3; k++) { const fx = px + (R() - 0.5) * 8, fz = pz + (R() - 0.5) * 8; flora.flower.push({ x: fx, y: H(fx, fz), z: fz, hue: R() }); }
    }
    if (R() < (slope > 0.3 ? 0.12 : 0.025) && !blocked(px, pz, 2)) flora.rock.push({ x: px + 3, y: H(px + 3, pz) - 0.4, z: pz, yaw, scale: 0.6 + R() * R() * 3, tint: [0.9 + R() * 0.2, 0.9 + R() * 0.2, 0.95 + R() * 0.2] });
  }
  // Spawn: at camp looking toward the castle and the sunset
  world.spawn = { x: camp.x + 6, z: camp.z + 2, yaw: Math.atan2(castle.x - camp.x, -(castle.z - camp.z)) };
  return world;
};
