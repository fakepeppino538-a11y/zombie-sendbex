const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const minimapCanvas = document.getElementById("minimap");
const minimapCtx = minimapCanvas.getContext("2d");

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

const TILE = 20;
const MAP_W = 96;
const MAP_H = 64;

const TILE_FLOOR = 0;
const TILE_WALL = 1;
const TILE_DOOR = 2;
const TILE_SEA = 3;
const TILE_ROOM = 4;

const map = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(TILE_FLOOR));
const openTiles = [];

const camera = {
  x: 0,
  y: 0,
  speed: 12
};

let tool = "human";
let paused = false;
let simSpeed = 1;
let frame = 0;
let dayTimer = 0;
let sidebarOpen = false;

window.setTool = (t) => (tool = t);
window.togglePause = () => (paused = !paused);
window.setSpeed = (v) => (simSpeed = v);
window.resetWorld = resetWorld;
window.toggleSidebar = toggleSidebar;
window.massSpawnCurrentTool = massSpawnCurrentTool;

const keys = {};
window.addEventListener("keydown", (e) => {
  keys[e.key.toLowerCase()] = true;
});
window.addEventListener("keyup", (e) => {
  keys[e.key.toLowerCase()] = false;
});

const humans = [];
const zombies = [];
const soldiers = [];
const bullets = [];
const particles = [];
const fires = [];
const smokes = [];
const boxes = [];
const logLines = [];

let nextId = 1;

function toggleSidebar() {
  sidebarOpen = !sidebarOpen;
  const sidebar = document.getElementById("sidebar");
  sidebar.classList.toggle("collapsed", !sidebarOpen);
  sidebar.classList.toggle("expanded", sidebarOpen);
}

function logEvent(text) {
  const mins = Math.floor(dayTimer) % 60;
  const hrs = Math.floor(dayTimer / 60) % 24;
  const stamp = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  logLines.unshift({ stamp, text });
  if (logLines.length > 6) logLines.pop();
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function inBounds(tx, ty) {
  return tx >= 0 && ty >= 0 && tx < MAP_W && ty < MAP_H;
}

function tileAt(tx, ty) {
  if (!inBounds(tx, ty)) return TILE_SEA;
  return map[ty][tx];
}

function setTile(tx, ty, value) {
  if (inBounds(tx, ty)) map[ty][tx] = value;
}

function isSolidTile(tx, ty) {
  const t = tileAt(tx, ty);
  return t === TILE_WALL || t === TILE_SEA;
}

function isPassableTile(tx, ty) {
  const t = tileAt(tx, ty);
  return t === TILE_FLOOR || t === TILE_DOOR || t === TILE_ROOM;
}

function tileCenter(tx, ty) {
  return {
    x: tx * TILE + TILE / 2,
    y: ty * TILE + TILE / 2
  };
}

function clearMap(fill = TILE_FLOOR) {
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      map[y][x] = fill;
    }
  }
}

function buildSeaBorder() {
  for (let x = 0; x < MAP_W; x++) {
    setTile(x, MAP_H - 1, TILE_SEA);
  }
  for (let y = 0; y < MAP_H; y++) {
    setTile(MAP_W - 1, y, TILE_SEA);
    setTile(MAP_W - 2, y, TILE_SEA);
    setTile(MAP_W - 3, y, TILE_SEA);
  }

  for (let x = MAP_W - 10; x < MAP_W; x++) {
    for (let y = 0; y < 4; y++) {
      setTile(x, y, TILE_WALL);
    }
  }
}

function carveDoor(tx, ty) {
  if (inBounds(tx, ty) && map[ty][tx] !== TILE_SEA) {
    map[ty][tx] = TILE_DOOR;
  }
}

function makeBuilding(x0, y0, w, h, seed) {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const border = x === x0 || y === y0 || x === x0 + w - 1 || y === y0 + h - 1;
      map[y][x] = border ? TILE_WALL : TILE_ROOM;
    }
  }

  const cx = x0 + Math.floor(w / 2);
  const cy = y0 + Math.floor(h / 2);

  for (let y = y0 + 1; y < y0 + h - 1; y++) {
    if (((y + seed) % 4) !== 0) map[y][cx] = TILE_WALL;
  }
  for (let x = x0 + 1; x < x0 + w - 1; x++) {
    if (((x + seed) % 4) !== 1) map[cy][x] = TILE_WALL;
  }

  carveDoor(cx, y0);
  carveDoor(cx, y0 + h - 1);
  carveDoor(x0, cy);
  carveDoor(x0 + w - 1, cy);
}

function addRoads() {
  const roads = [
    { x: 2, y: 10, w: MAP_W - 7, h: 2 },
    { x: 2, y: 26, w: MAP_W - 7, h: 2 },
    { x: 2, y: 42, w: MAP_W - 7, h: 2 },
    { x: 12, y: 2, w: 2, h: MAP_H - 8 },
    { x: 29, y: 2, w: 2, h: MAP_H - 8 },
    { x: 46, y: 2, w: 2, h: MAP_H - 8 },
    { x: 63, y: 2, w: 2, h: MAP_H - 8 },
    { x: 80, y: 2, w: 2, h: MAP_H - 8 }
  ];

  for (const r of roads) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        if (inBounds(x, y) && map[y][x] !== TILE_SEA) {
          map[y][x] = TILE_FLOOR;
        }
      }
    }
  }
}

function buildCityMap() {
  clearMap(TILE_FLOOR);
  buildSeaBorder();

  const blocks = [
    [3, 3, 8, 6], [14, 3, 13, 6], [31, 3, 14, 6], [48, 3, 13, 6], [65, 3, 13, 6], [82, 3, 10, 6],
    [3, 13, 8, 10], [14, 13, 13, 10], [31, 13, 14, 10], [48, 13, 13, 10], [65, 13, 13, 10], [82, 13, 10, 10],
    [3, 29, 8, 10], [14, 29, 13, 10], [31, 29, 14, 10], [48, 29, 13, 10], [65, 29, 13, 10], [82, 29, 10, 10],
    [3, 45, 8, 8], [14, 45, 13, 8], [31, 45, 14, 8], [48, 45, 13, 8], [65, 45, 13, 8], [82, 45, 10, 8]
  ];

  let seed = 1;
  for (const [x, y, w, h] of blocks) {
    if (x + w >= MAP_W - 4 || y + h >= MAP_H - 4) continue;
    makeBuilding(x, y, w, h, seed++);
  }

  addRoads();

  for (let y = 17; y < 25; y++) {
    for (let x = 39; x < 51; x++) {
      if (inBounds(x, y) && map[y][x] !== TILE_SEA) map[y][x] = TILE_FLOOR;
    }
  }

  for (let y = 31; y < 37; y++) {
    for (let x = 42; x < 54; x++) {
      if (inBounds(x, y) && map[y][x] !== TILE_SEA) map[y][x] = TILE_FLOOR;
    }
  }

  for (let x = 41; x < 56; x++) {
    setTile(x, MAP_H - 6, TILE_WALL);
  }
  for (let y = MAP_H - 6; y < MAP_H - 1; y++) {
    setTile(48, y, TILE_WALL);
    setTile(49, y, TILE_WALL);
  }

  openTiles.length = 0;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      if (isPassableTile(x, y)) openTiles.push({ x, y });
    }
  }
}

buildCityMap();

const worldWidthPx = MAP_W * TILE;
const worldHeightPx = MAP_H * TILE;

camera.x = worldWidthPx / 2 - canvas.width / 2;
camera.y = worldHeightPx / 2 - canvas.height / 2;

function clampCamera() {
  camera.x = clamp(camera.x, 0, Math.max(0, worldWidthPx - canvas.width));
  camera.y = clamp(camera.y, 0, Math.max(0, worldHeightPx - canvas.height));
}

function circleBlocked(x, y, r) {
  const left = Math.floor((x - r) / TILE);
  const right = Math.floor((x + r) / TILE);
  const top = Math.floor((y - r) / TILE);
  const bottom = Math.floor((y + r) / TILE);

  for (let ty = top; ty <= bottom; ty++) {
    for (let tx = left; tx <= right; tx++) {
      if (isSolidTile(tx, ty)) return true;
    }
  }
  return false;
}

function nearestOpenTile(tx, ty, range = 8) {
  if (isPassableTile(tx, ty)) return { x: tx, y: ty };

  for (let r = 1; r <= range; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const ax = tx + dx;
        const ay = ty + dy;
        if (!inBounds(ax, ay)) continue;
        if (isPassableTile(ax, ay)) return { x: ax, y: ay };
      }
    }
  }
  return null;
}

function nearestOpenPoint(x, y, range = 8) {
  const t = nearestOpenTile(Math.floor(x / TILE), Math.floor(y / TILE), range);
  return t ? tileCenter(t.x, t.y) : { x, y };
}

function hasLineOfSight(x1, y1, x2, y2) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 6));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const y = y1 + (y2 - y1) * t;
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    if (isSolidTile(tx, ty)) return false;
  }
  return true;
}

function key(tx, ty) {
  return `${tx},${ty}`;
}

function heuristic(ax, ay, bx, by) {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

function findPath(startX, startY, goalX, goalY) {
  const start = nearestOpenTile(Math.floor(startX / TILE), Math.floor(startY / TILE), 6);
  const goal = nearestOpenTile(Math.floor(goalX / TILE), Math.floor(goalY / TILE), 6);
  if (!start || !goal) return [];

  const open = [];
  const cameFrom = new Map();
  const gScore = new Map();
  const closed = new Set();

  const startKey = key(start.x, start.y);
  const goalKey = key(goal.x, goal.y);

  open.push({ x: start.x, y: start.y, f: 0 });
  gScore.set(startKey, 0);

  const dirs = [[1,0],[-1,0],[0,1],[0,-1]];
  let safety = 0;

  while (open.length && safety++ < 12000) {
    open.sort((a, b) => a.f - b.f);
    const current = open.shift();
    const cKey = key(current.x, current.y);

    if (cKey === goalKey) {
      const path = [];
      let cur = cKey;
      while (cameFrom.has(cur)) {
        const [cx, cy] = cur.split(",").map(Number);
        path.push(tileCenter(cx, cy));
        cur = cameFrom.get(cur);
      }
      path.reverse();
      return path;
    }

    closed.add(cKey);

    for (const [dx, dy] of dirs) {
      const nx = current.x + dx;
      const ny = current.y + dy;
      const nKey = key(nx, ny);

      if (!inBounds(nx, ny) || !isPassableTile(nx, ny) || closed.has(nKey)) continue;

      const tentative = (gScore.get(cKey) ?? 999999) + 1;
      const existing = gScore.get(nKey);

      if (existing === undefined || tentative < existing) {
        cameFrom.set(nKey, cKey);
        gScore.set(nKey, tentative);
        const f = tentative + heuristic(nx, ny, goal.x, goal.y);

        const found = open.find((n) => n.x === nx && n.y === ny);
        if (found) found.f = f;
        else open.push({ x: nx, y: ny, f });
      }
    }
  }

  return [];
}

function moveEntity(entity, dx, dy) {
  const nx = entity.x + dx;
  const ny = entity.y + dy;

  if (!circleBlocked(nx, entity.y, entity.radius)) entity.x = nx;
  if (!circleBlocked(entity.x, ny, entity.radius)) entity.y = ny;
}

function createParticles(x, y, color, amount = 10, spread = 4, life = 20) {
  for (let i = 0; i < amount; i++) {
    particles.push({
      x,
      y,
      dx: (Math.random() - 0.5) * spread,
      dy: (Math.random() - 0.5) * spread,
      life: life + Math.random() * 8,
      color
    });
  }
}

function spawnEntity(type, x, y) {
  const p = nearestOpenPoint(x, y, 8);
  const id = nextId++;

  const base = {
    id,
    x: p.x,
    y: p.y,
    radius: 6,
    speed: 1.2,
    path: [],
    pathIndex: 0,
    repathAt: 0,
    alertUntil: 0,
    alertX: 0,
    alertY: 0,
    wanderDx: Math.random() - 0.5,
    wanderDy: Math.random() - 0.5,
    wanderAt: 0
  };

  if (type === "human") {
    humans.push({
      ...base,
      type: "human",
      color: "#46dff3",
      speed: 1.35,
      radius: 5.6,
      panicUntil: 0,
      state: "idle"
    });
  } else if (type === "zombie") {
    zombies.push({
      ...base,
      type: "zombie",
      color: "#67f04d",
      speed: 1.12 + Math.random() * 0.25,
      radius: 6.3,
      health: 100,
      huntUntil: 0,
      state: "idle"
    });
  } else if (type === "soldier") {
    soldiers.push({
      ...base,
      type: "soldier",
      color: "#f2ae56",
      speed: 1.5,
      radius: 5.8,
      health: 100,
      reload: 0,
      combatUntil: 0,
      ammo: 18,
      state: "idle"
    });
  }
}

function resetWorld() {
  humans.length = 0;
  zombies.length = 0;
  soldiers.length = 0;
  bullets.length = 0;
  particles.length = 0;
  fires.length = 0;
  smokes.length = 0;
  boxes.length = 0;
  logLines.length = 0;
  seedSimulation();
  logEvent("World reset.");
}

function randomOpenSpawn() {
  for (let i = 0; i < 500; i++) {
    const t = openTiles[(Math.random() * openTiles.length) | 0];
    if (!t) break;
    const p = tileCenter(t.x, t.y);
    if (!circleBlocked(p.x, p.y, 6)) return p;
  }
  return { x: worldWidthPx / 2, y: worldHeightPx / 2 };
}

function seedSimulation() {
  for (let i = 0; i < 158; i++) {
    const p = randomOpenSpawn();
    spawnEntity("human", p.x, p.y);
  }
  for (let i = 0; i < 87; i++) {
    const p = randomOpenSpawn();
    spawnEntity("zombie", p.x, p.y);
  }
  for (let i = 0; i < 45; i++) {
    const p = randomOpenSpawn();
    spawnEntity("soldier", p.x, p.y);
  }
}
seedSimulation();

function alertHumans(source, x, y, radius = 220, ttl = 140) {
  for (const h of humans) {
    if (h.id === source.id) continue;
    const d = Math.hypot(h.x - source.x, h.y - source.y);
    if (d <= radius) {
      h.panicUntil = Math.max(h.panicUntil, frame + ttl);
      h.alertUntil = Math.max(h.alertUntil, frame + ttl);
      h.alertX = x;
      h.alertY = y;
      h.state = "flee";
    }
  }
}

function alertZombies(source, x, y, radius = 220, ttl = 140) {
  for (const z of zombies) {
    if (z.id === source.id) continue;
    const d = Math.hypot(z.x - source.x, z.y - source.y);
    if (d <= radius) {
      z.huntUntil = Math.max(z.huntUntil, frame + ttl);
      z.alertUntil = Math.max(z.alertUntil, frame + ttl);
      z.alertX = x;
      z.alertY = y;
      z.state = "hunt";
    }
  }
}

function alertSoldiers(source, x, y, radius = 220, ttl = 140) {
  for (const s of soldiers) {
    if (s.id === source.id) continue;
    const d = Math.hypot(s.x - source.x, s.y - source.y);
    if (d <= radius) {
      s.combatUntil = Math.max(s.combatUntil, frame + ttl);
      s.alertUntil = Math.max(s.alertUntil, frame + ttl);
      s.alertX = x;
      s.alertY = y;
      s.state = "combat";
    }
  }
}

function nearestVisibleEntity(source, list, maxDist) {
  let best = null;
  let bestDist = Infinity;
  for (const e of list) {
    const d = Math.hypot(e.x - source.x, e.y - source.y);
    if (d < maxDist && d < bestDist && hasLineOfSight(source.x, source.y, e.x, e.y)) {
      best = e;
      bestDist = d;
    }
  }
  return best ? { entity: best, dist: bestDist } : null;
}

function setGoalPath(entity, goalX, goalY) {
  if (frame < entity.repathAt) return;
  entity.path = findPath(entity.x, entity.y, goalX, goalY);
  entity.pathIndex = 0;
  entity.repathAt = frame + 12;
}

function followPath(entity, speed) {
  if (!entity.path || entity.pathIndex >= entity.path.length) return false;

  const node = entity.path[entity.pathIndex];
  const dx = node.x - entity.x;
  const dy = node.y - entity.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 4) {
    entity.pathIndex++;
    return true;
  }

  moveEntity(entity, (dx / dist) * speed, (dy / dist) * speed);
  return true;
}

function fleePointFrom(entity, dangerX, dangerY, tiles = 10) {
  const dx = entity.x - dangerX;
  const dy = entity.y - dangerY;
  const len = Math.hypot(dx, dy) || 1;

  const targetX = entity.x + (dx / len) * TILE * tiles;
  const targetY = entity.y + (dy / len) * TILE * tiles;

  return nearestOpenPoint(targetX, targetY, 10);
}

function spawnBullet(x, y, dx, dy, owner) {
  bullets.push({
    x, y, dx, dy,
    life: 90,
    owner,
    damage: 24
  });
}

function spawnFire(x, y) {
  fires.push({ x, y, life: 420 });
  logEvent("Fire spawned.");
}

function spawnSmoke(x, y) {
  smokes.push({ x, y, life: 260 });
  logEvent("Smoke released.");
}

function spawnBox(x, y) {
  boxes.push({ x, y, ammo: 24 });
  logEvent("Supply box spawned.");
}

function doExplosion(x, y, radius = 120) {
  createParticles(x, y, "#ff9a2d", 70, 7, 26);
  logEvent("Explosion!");

  for (let i = humans.length - 1; i >= 0; i--) {
    if (Math.hypot(humans[i].x - x, humans[i].y - y) < radius) humans.splice(i, 1);
  }
  for (let i = soldiers.length - 1; i >= 0; i--) {
    if (Math.hypot(soldiers[i].x - x, soldiers[i].y - y) < radius) soldiers.splice(i, 1);
  }
  for (let i = zombies.length - 1; i >= 0; i--) {
    if (Math.hypot(zombies[i].x - x, zombies[i].y - y) < radius) zombies.splice(i, 1);
  }
}

function deleteNearestEntity(x, y) {
  const all = [
    ...humans.map((e) => ({ e, type: "human" })),
    ...zombies.map((e) => ({ e, type: "zombie" })),
    ...soldiers.map((e) => ({ e, type: "soldier" })),
    ...fires.map((e) => ({ e, type: "fire" })),
    ...smokes.map((e) => ({ e, type: "smoke" })),
    ...boxes.map((e) => ({ e, type: "box" }))
  ];

  let best = null;
  let bestDist = Infinity;
  for (const item of all) {
    const d = Math.hypot(item.e.x - x, item.e.y - y);
    if (d < 22 && d < bestDist) {
      bestDist = d;
      best = item;
    }
  }

  if (!best) return;

  const removeFrom = (arr) => {
    const idx = arr.indexOf(best.e);
    if (idx >= 0) arr.splice(idx, 1);
  };

  removeFrom(humans);
  removeFrom(zombies);
  removeFrom(soldiers);
  removeFrom(fires);
  removeFrom(smokes);
  removeFrom(boxes);
  logEvent("Erased.");
}

function massSpawnCurrentTool() {
  const count = Math.max(1, Math.min(500, parseInt(document.getElementById("spawnCount").value || "25", 10)));
  const spread = Math.max(0, Math.min(400, parseInt(document.getElementById("spawnSpread").value || "60", 10)));

  const center = screenToWorld(canvas.width / 2, canvas.height / 2);

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const radius = Math.random() * spread;
    const x = center.x + Math.cos(angle) * radius;
    const y = center.y + Math.sin(angle) * radius;

    if (tool === "human") spawnEntity("human", x, y);
    else if (tool === "zombie") spawnEntity("zombie", x, y);
    else if (tool === "soldier") spawnEntity("soldier", x, y);
    else if (tool === "fire") spawnFire(x, y);
    else if (tool === "smoke") spawnSmoke(x, y);
    else if (tool === "box") spawnBox(x, y);
    else if (tool === "explosion") doExplosion(x, y, 120);
  }

  logEvent(`Mass spawned ${count} ${tool}${count === 1 ? "" : "s"}.`);
}

canvas.addEventListener("mousedown", (e) => {
  const p = { x: e.clientX + camera.x, y: e.clientY + camera.y };

  if (tool === "human") spawnEntity("human", p.x, p.y);
  else if (tool === "zombie") spawnEntity("zombie", p.x, p.y);
  else if (tool === "soldier") spawnEntity("soldier", p.x, p.y);
  else if (tool === "explosion") doExplosion(p.x, p.y, 140);
  else if (tool === "fire") spawnFire(p.x, p.y);
  else if (tool === "smoke") spawnSmoke(p.x, p.y);
  else if (tool === "box") spawnBox(p.x, p.y);
  else if (tool === "erase") deleteNearestEntity(p.x, p.y);
});

window.addEventListener("keydown", (e) => {
  if (e.key === "e") {
    const p = screenToWorld(canvas.width / 2, canvas.height / 2);
    spawnFire(p.x, p.y);
  }

  if (e.key === "m") {
    massSpawnCurrentTool();
  }

  if (e.key === "tab") {
    e.preventDefault();
    toggleSidebar();
  }
});

function updateHumans() {
  for (const h of humans) {
    const seen = nearestVisibleEntity(h, zombies, 240);

    if (seen) {
      h.panicUntil = frame + 180;
      h.alertUntil = frame + 120;
      h.alertX = seen.entity.x;
      h.alertY = seen.entity.y;
      h.state = "flee";
      alertHumans(h, seen.entity.x, seen.entity.y, 230, 130);
    }

    if (frame < h.panicUntil) {
      const fleeGoal = fleePointFrom(h, h.alertX, h.alertY, 11);
      setGoalPath(h, fleeGoal.x, fleeGoal.y);
      followPath(h, h.speed * 1.85);
    } else {
      h.state = "wander";
      h.wanderAt--;

      if (h.wanderAt <= 0) {
        h.wanderAt = 40 + ((Math.random() * 60) | 0);
        h.wanderDx = Math.random() - 0.5;
        h.wanderDy = Math.random() - 0.5;
      }

      const p = nearestOpenPoint(h.x + h.wanderDx * 40, h.y + h.wanderDy * 40, 4);
      setGoalPath(h, p.x, p.y);
      followPath(h, h.speed * 0.5);
    }
  }
}

function updateZombies() {
  for (const z of zombies) {
    const seen = nearestVisibleEntity(z, [...humans, ...soldiers], 280);

    if (seen) {
      z.huntUntil = frame + 180;
      z.alertUntil = frame + 120;
      z.alertX = seen.entity.x;
      z.alertY = seen.entity.y;
      z.state = "hunt";
      alertZombies(z, seen.entity.x, seen.entity.y, 240, 130);
    }

    if (frame < z.huntUntil) {
      if (hasLineOfSight(z.x, z.y, z.alertX, z.alertY)) {
        const dx = z.alertX - z.x;
        const dy = z.alertY - z.y;
        const len = Math.hypot(dx, dy) || 1;
        moveEntity(z, (dx / len) * z.speed, (dy / len) * z.speed);
      } else {
        setGoalPath(z, z.alertX, z.alertY);
        followPath(z, z.speed * 0.95);
      }
    } else {
      z.state = "wander";
      z.wanderAt--;

      if (z.wanderAt <= 0) {
        z.wanderAt = 45 + ((Math.random() * 70) | 0);
        z.wanderDx = Math.random() - 0.5;
        z.wanderDy = Math.random() - 0.5;
      }

      const p = nearestOpenPoint(z.x + z.wanderDx * 60, z.y + z.wanderDy * 60, 4);
      setGoalPath(z, p.x, p.y);
      followPath(z, z.speed * 0.42);
    }
  }
}

function updateSoldiers() {
  for (const s of soldiers) {
    s.reload = Math.max(0, s.reload - 1);

    const seen = nearestVisibleEntity(s, zombies, 360);

    if (seen) {
      s.combatUntil = frame + 200;
      s.alertUntil = frame + 140;
      s.alertX = seen.entity.x;
      s.alertY = seen.entity.y;
      s.state = "combat";
      alertSoldiers(s, seen.entity.x, seen.entity.y, 260, 120);
    }

    if (frame < s.combatUntil) {
      const target = nearestVisibleEntity(s, zombies, 380);

      if (target) {
        const dx = target.entity.x - s.x;
        const dy = target.entity.y - s.y;
        const dist = target.dist || Math.hypot(dx, dy) || 1;
        const len = Math.hypot(dx, dy) || 1;

        if (dist > 180) {
          moveEntity(s, (dx / len) * s.speed, (dy / len) * s.speed);
        } else if (dist < 120) {
          moveEntity(s, (-dx / len) * s.speed, (-dy / len) * s.speed);
        }

        if (s.reload === 0 && hasLineOfSight(s.x, s.y, target.entity.x, target.entity.y)) {
          s.reload = 16;
          spawnBullet(s.x, s.y, (dx / len) * 8.6, (dy / len) * 8.6, "soldier");
          createParticles(s.x, s.y, "#ffd75a", 3, 2.2, 12);
        }
      } else {
        setGoalPath(s, s.alertX, s.alertY);
        followPath(s, s.speed * 0.8);
      }
    } else {
      s.state = "idle";
      s.wanderAt--;

      if (s.wanderAt <= 0) {
        s.wanderAt = 50 + ((Math.random() * 80) | 0);
        s.wanderDx = Math.random() - 0.5;
        s.wanderDy = Math.random() - 0.5;
      }

      const p = nearestOpenPoint(s.x + s.wanderDx * 40, s.y + s.wanderDy * 40, 4);
      setGoalPath(s, p.x, p.y);
      followPath(s, s.speed * 0.55);
    }
  }
}

function updateBullets() {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.dx;
    b.y += b.dy;
    b.life--;

    if (isSolidTile(Math.floor(b.x / TILE), Math.floor(b.y / TILE))) {
      bullets.splice(i, 1);
      continue;
    }

    if (b.owner === "soldier") {
      let hit = false;
      for (let j = zombies.length - 1; j >= 0; j--) {
        const z = zombies[j];
        if (Math.hypot(z.x - b.x, z.y - b.y) < z.radius + 1) {
          z.health -= b.damage;
          createParticles(z.x, z.y, "#db3344", 7, 3, 18);
          bullets.splice(i, 1);
          hit = true;

          if (z.health <= 0) {
            createParticles(z.x, z.y, "#ff2a2a", 18, 5, 28);
            zombies.splice(j, 1);
            logEvent("Zombie killed.");
          }
          break;
        }
      }
      if (hit) continue;
    }

    if (b.life <= 0) bullets.splice(i, 1);
  }
}

function infectContacts() {
  for (let zi = zombies.length - 1; zi >= 0; zi--) {
    const z = zombies[zi];

    for (let hi = humans.length - 1; hi >= 0; hi--) {
      const h = humans[hi];
      if (Math.hypot(h.x - z.x, h.y - z.y) < h.radius + z.radius - 1) {
        humans.splice(hi, 1);
        spawnEntity("zombie", h.x, h.y);
        createParticles(h.x, h.y, "#67ff67", 16, 5, 22);
        logEvent("Zombie infected a human.");
        break;
      }
    }

    for (let si = soldiers.length - 1; si >= 0; si--) {
      const s = soldiers[si];
      if (Math.hypot(s.x - z.x, s.y - z.y) < s.radius + z.radius - 1) {
        soldiers.splice(si, 1);
        if (Math.random() < 0.72) {
          spawnEntity("zombie", s.x, s.y);
          createParticles(s.x, s.y, "#67ff67", 16, 5, 22);
          logEvent("A soldier was infected.");
        } else {
          createParticles(s.x, s.y, "#ff5555", 12, 4, 18);
          logEvent("A soldier was killed.");
        }
        break;
      }
    }
  }
}

function updateFires() {
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i];
    f.life--;

    if (frame % 3 === 0) {
      createParticles(f.x, f.y, "#ff7a21", 2, 2.5, 12);
    }

    const damage = (arr) => {
      for (let e of arr) {
        if (Math.hypot(e.x - f.x, e.y - f.y) < 18) {
          e.health = (e.health ?? 100) - 0.25;
        }
      }
    };

    damage(humans);
    damage(zombies);
    damage(soldiers);

    if (f.life <= 0) fires.splice(i, 1);
  }
}

function updateSmoke() {
  for (let i = smokes.length - 1; i >= 0; i--) {
    const s = smokes[i];
    s.life--;
    if (frame % 5 === 0) createParticles(s.x, s.y, "rgba(170,170,170,0.35)", 1, 3, 16);
    if (s.life <= 0) smokes.splice(i, 1);
  }
}

function updateBoxes() {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];

    for (const s of soldiers) {
      if (Math.hypot(s.x - b.x, s.y - b.y) < 15) {
        s.ammo += b.ammo;
        boxes.splice(i, 1);
        logEvent("Supply box used.");
        break;
      }
    }
  }
}

function updateParticles() {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.dx;
    p.y += p.dy;
    p.life -= 1;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

function updateCamera() {
  if (keys["arrowup"]) camera.y -= camera.speed;
  if (keys["arrowdown"]) camera.y += camera.speed;
  if (keys["arrowleft"]) camera.x -= camera.speed;
  if (keys["arrowright"]) camera.x += camera.speed;
  clampCamera();
}

function drawMap() {
  const startX = Math.max(0, Math.floor(camera.x / TILE) - 1);
  const startY = Math.max(0, Math.floor(camera.y / TILE) - 1);
  const endX = Math.min(MAP_W, Math.ceil((camera.x + canvas.width) / TILE) + 1);
  const endY = Math.min(MAP_H, Math.ceil((camera.y + canvas.height) / TILE) + 1);

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const tile = map[y][x];

      let color = "#d9d2a5";
      if (tile === TILE_ROOM) color = "#ddd7af";
      if (tile === TILE_WALL) color = "#050505";
      if (tile === TILE_DOOR) color = "#946f44";
      if (tile === TILE_SEA) color = "#74a8e0";

      ctx.fillStyle = color;
      ctx.fillRect(x * TILE - camera.x, y * TILE - camera.y, TILE, TILE);

      if (tile === TILE_FLOOR || tile === TILE_ROOM) {
        ctx.fillStyle = tile === TILE_ROOM ? "rgba(0,0,0,0.04)" : "rgba(0,0,0,0.03)";
        ctx.fillRect(x * TILE + 5 - camera.x, y * TILE + 5 - camera.y, 3, 3);
      }
    }
  }
}

function drawDots(arr, color, radius) {
  for (const e of arr) {
    ctx.beginPath();
    ctx.fillStyle = color;
    ctx.arc(e.x - camera.x, e.y - camera.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEntities() {
  drawDots(humans, "#46dff3", 5.6);
  drawDots(zombies, "#67f04d", 6.2);
  drawDots(soldiers, "#f2ae56", 5.8);

  for (const b of boxes) {
    ctx.fillStyle = "#8bc3ff";
    ctx.fillRect(b.x - camera.x - 5, b.y - camera.y - 5, 10, 10);
  }

  for (const f of fires) {
    ctx.beginPath();
    ctx.fillStyle = "rgba(255,130,30,0.9)";
    ctx.arc(f.x - camera.x, f.y - camera.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const s of smokes) {
    ctx.beginPath();
    ctx.fillStyle = "rgba(180,180,180,0.35)";
    ctx.arc(s.x - camera.x, s.y - camera.y, 8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBullets() {
  ctx.fillStyle = "#ffe168";
  for (const b of bullets) {
    ctx.fillRect(b.x - camera.x - 1, b.y - camera.y - 1, 3, 3);
  }
}

function drawParticles() {
  for (const p of particles) {
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - camera.x, p.y - camera.y, 2, 2);
  }
}

function updateMinimap() {
  const w = minimapCanvas.width;
  const h = minimapCanvas.height;

  minimapCtx.clearRect(0, 0, w, h);
  minimapCtx.fillStyle = "#151515";
  minimapCtx.fillRect(0, 0, w, h);

  const sx = w / MAP_W;
  const sy = h / MAP_H;

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const t = map[y][x];
      if (t === TILE_WALL) minimapCtx.fillStyle = "#000";
      else if (t === TILE_SEA) minimapCtx.fillStyle = "#0f3d75";
      else if (t === TILE_DOOR) minimapCtx.fillStyle = "#b68454";
      else minimapCtx.fillStyle = "#d8d0a7";
      minimapCtx.fillRect(x * sx, y * sy, Math.max(1, sx), Math.max(1, sy));
    }
  }

  minimapCtx.fillStyle = "#46dff3";
  for (const h2 of humans) minimapCtx.fillRect((h2.x / TILE) * sx, (h2.y / TILE) * sy, 2, 2);

  minimapCtx.fillStyle = "#67f04d";
  for (const z of zombies) minimapCtx.fillRect((z.x / TILE) * sx, (z.y / TILE) * sy, 2, 2);

  minimapCtx.fillStyle = "#f2ae56";
  for (const s2 of soldiers) minimapCtx.fillRect((s2.x / TILE) * sx, (s2.y / TILE) * sy, 2, 2);

  minimapCtx.strokeStyle = "#ffffff";
  minimapCtx.strokeRect(
    (camera.x / worldWidthPx) * w,
    (camera.y / worldHeightPx) * h,
    (canvas.width / worldWidthPx) * w,
    (canvas.height / worldHeightPx) * h
  );
}

function updateUI() {
  const day = Math.floor(dayTimer / 24) + 1;
  const hour = Math.floor(dayTimer) % 24;
  const minute = Math.floor((dayTimer * 60) % 60);

  document.getElementById("stats").innerHTML =
    `<span style="color:#5fdfff;font-weight:700;">Humans: ${humans.length}</span> &nbsp;&nbsp;
     <span style="color:#72ef5a;font-weight:700;">Zombies: ${zombies.length}</span> &nbsp;&nbsp;
     <span style="color:#ffbb4c;font-weight:700;">Soldiers: ${soldiers.length}</span>`;

  document.getElementById("clock").innerHTML =
    `Day: ${day} &nbsp;&nbsp; ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

  document.getElementById("footerlog").innerHTML = logLines.length
    ? logLines.map((l) => `<div><span style="opacity:.7">${l.stamp}</span> <span style="color:#fff">${l.text}</span></div>`).join("")
    : `Humans flee when they see zombies and alert nearby humans.<br>Zombies alert nearby zombies and only chase what they can see.<br>Soldiers alert nearby soldiers, shoot bullets, and can be infected.`;
}

function screenToWorld(sx, sy) {
  return { x: sx + camera.x, y: sy + camera.y };
}

canvas.addEventListener("mousedown", (e) => {
  const p = screenToWorld(e.clientX, e.clientY);

  if (tool === "human") spawnEntity("human", p.x, p.y);
  else if (tool === "zombie") spawnEntity("zombie", p.x, p.y);
  else if (tool === "soldier") spawnEntity("soldier", p.x, p.y);
  else if (tool === "explosion") doExplosion(p.x, p.y, 140);
  else if (tool === "fire") spawnFire(p.x, p.y);
  else if (tool === "smoke") spawnSmoke(p.x, p.y);
  else if (tool === "box") spawnBox(p.x, p.y);
  else if (tool === "erase") deleteNearestEntity(p.x, p.y);
});

window.addEventListener("keydown", (e) => {
  if (e.key === "e") {
    const p = screenToWorld(canvas.width / 2, canvas.height / 2);
    spawnFire(p.x, p.y);
  }

  if (e.key === "m") {
    massSpawnCurrentTool();
  }

  if (e.key === "tab") {
    e.preventDefault();
    toggleSidebar();
  }
});

function updateAll() {
  updateCamera();
  updateHumans();
  updateZombies();
  updateSoldiers();
  infectContacts();
  updateBullets();
  updateFires();
  updateSmoke();
  updateBoxes();
  updateParticles();
}

function gameLoop() {
  frame++;

  if (!paused) {
    for (let i = 0; i < simSpeed; i++) {
      dayTimer += 0.02;
      updateAll();
    }
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawMap();
  drawBullets();
  drawParticles();
  drawEntities();

  updateMinimap();
  updateUI();

  requestAnimationFrame(gameLoop);
}

gameLoop();