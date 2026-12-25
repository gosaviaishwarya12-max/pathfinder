export class RectObstacle {
  constructor(x, y, w, h) {
    if (w <= 0 || h <= 0) {
      throw new Error(`rectangle width/height must be > 0, got ${w}x${h}`);
    }
    this.type = 'rect';
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
  }

  containsPoint(px, py, margin = 0) {
    return (
      px >= this.x - margin &&
      px <= this.x + this.w + margin &&
      py >= this.y - margin &&
      py <= this.y + this.h + margin
    );
  }

  intersectsSegment(p1, p2, margin = 0) {
    const rx0 = this.x - margin;
    const ry0 = this.y - margin;
    const rx1 = this.x + this.w + margin;
    const ry1 = this.y + this.h + margin;
    return segmentIntersectsAABB(p1, p2, rx0, ry0, rx1, ry1);
  }
}

export class CircleObstacle {
  constructor(x, y, r) {
    if (r <= 0) {
      throw new Error(`circle radius must be > 0, got ${r}`);
    }
    this.type = 'circle';
    this.x = x;
    this.y = y;
    this.r = r;
  }

  containsPoint(px, py, margin = 0) {
    return Math.hypot(px - this.x, py - this.y) <= this.r + margin;
  }

  intersectsSegment(p1, p2, margin = 0) {
    return pointToSegmentDistance([this.x, this.y], p1, p2) <= this.r + margin;
  }
}

export function pointToSegmentDistance(pt, a, b) {
  const [px, py] = pt;
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy);
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * dx;
  const cy = ay + t * dy;
  return Math.hypot(px - cx, py - cy);
}

export function segmentIntersectsAABB(p1, p2, rx0, ry0, rx1, ry1) {
  const [x1, y1] = p1;
  const [x2, y2] = p2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx0, rx1 - x1, y1 - ry0, ry1 - y1];
  for (let i = 0; i < 4; i++) {
    const pi = p[i];
    const qi = q[i];
    if (pi === 0) {
      if (qi < 0) return false;
    } else {
      const t = qi / pi;
      if (pi < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

export class Environment {
  constructor(width = 200, height = 200, start = [20, 20], goal = [180, 180]) {
    if (width <= 0 || height <= 0) {
      throw new Error(`width/height must be > 0, got ${width}x${height}`);
    }
    this.width = width;
    this.height = height;
    this.start = [...start];
    this.goal = [...goal];
    this.obstacles = [];
  }

  clone() {
    const copy = new Environment(this.width, this.height, this.start, this.goal);
    for (const obs of this.obstacles) {
      if (obs.type === 'rect') {
        copy.addRect(obs.x, obs.y, obs.w, obs.h);
      } else {
        copy.addCircle(obs.x, obs.y, obs.r);
      }
    }
    return copy;
  }

  addRect(x, y, w, h) {
    const obs = new RectObstacle(x, y, w, h);
    this.obstacles.push(obs);
    return obs;
  }

  addCircle(x, y, r) {
    const obs = new CircleObstacle(x, y, r);
    this.obstacles.push(obs);
    return obs;
  }

  clearObstacles() {
    this.obstacles = [];
  }

  removeObstacleAt(x, y) {
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      if (this.obstacles[i].containsPoint(x, y)) {
        this.obstacles.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  addRandomObstacles(n = 5, minSize = 10, maxSize = 30, rng = Math.random, avoidRadius = 15) {
    let placed = 0;
    let attempts = 0;
    while (placed < n && attempts < n * 50) {
      attempts++;
      const shape = rng() < 0.5 ? 'rect' : 'circle';
      let obs;
      let center;
      if (shape === 'rect') {
        const w = minSize + rng() * (maxSize - minSize);
        const h = minSize + rng() * (maxSize - minSize);
        const x = rng() * (this.width - w);
        const y = rng() * (this.height - h);
        center = [x + w / 2, y + h / 2];
        obs = new RectObstacle(x, y, w, h);
      } else {
        const r = minSize / 2 + rng() * ((maxSize - minSize) / 2);
        const x = r + rng() * (this.width - 2 * r);
        const y = r + rng() * (this.height - 2 * r);
        center = [x, y];
        obs = new CircleObstacle(x, y, r);
      }
      if (Math.hypot(center[0] - this.start[0], center[1] - this.start[1]) < avoidRadius) continue;
      if (Math.hypot(center[0] - this.goal[0], center[1] - this.goal[1]) < avoidRadius) continue;
      this.obstacles.push(obs);
      placed++;
    }
    return placed;
  }

  pointInCollision(px, py, margin = 0) {
    if (px < 0 || px > this.width || py < 0 || py > this.height) return true;
    for (const obs of this.obstacles) {
      if (obs.containsPoint(px, py, margin)) return true;
    }
    return false;
  }

  segmentInCollision(p1, p2, margin = 0) {
    for (const obs of this.obstacles) {
      if (obs.intersectsSegment(p1, p2, margin)) return true;
    }
    return false;
  }

  toGrid(resolution = 5, margin = 0) {
    if (resolution <= 0) {
      throw new Error(`resolution must be > 0, got ${resolution}`);
    }
    const cols = Math.max(1, Math.floor(this.width / resolution));
    const rows = Math.max(1, Math.floor(this.height / resolution));
    const grid = Array.from({ length: rows }, () => new Array(cols).fill(0));
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const cx = col * resolution + resolution / 2;
        const cy = row * resolution + resolution / 2;
        if (this.pointInCollision(cx, cy, margin)) {
          grid[row][col] = 1;
        }
      }
    }
    return { grid, cols, rows };
  }
}

export function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function makeRng(seed) {
  if (seed === undefined || seed === null) return Math.random;
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pathLength(path) {
  if (!path || path.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    total += dist(path[i], path[i + 1]);
  }
  return total;
}

export class MinHeap {
  constructor() {
    this.arr = [];
  }

  get size() {
    return this.arr.length;
  }

  push(item) {
    this.arr.push(item);
    let i = this.arr.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.arr[p][0] <= this.arr[i][0]) break;
      [this.arr[p], this.arr[i]] = [this.arr[i], this.arr[p]];
      i = p;
    }
  }

  pop() {
    const top = this.arr[0];
    const last = this.arr.pop();
    if (this.arr.length > 0) {
      this.arr[0] = last;
      let i = 0;
      while (true) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let smallest = i;
        if (l < this.arr.length && this.arr[l][0] < this.arr[smallest][0]) smallest = l;
        if (r < this.arr.length && this.arr[r][0] < this.arr[smallest][0]) smallest = r;
        if (smallest === i) break;
        [this.arr[i], this.arr[smallest]] = [this.arr[smallest], this.arr[i]];
        i = smallest;
      }
    }
    return top;
  }
}

export function buildDemoEnvironment() {
  const env = new Environment(200, 200, [20, 20], [180, 180]);
  env.addRect(70, 60, 40, 60);
  env.addRect(120, 130, 50, 30);
  env.addCircle(150, 60, 20);
  env.addCircle(60, 150, 18);
  return env;
}

export function buildCorridorEnvironment() {
  const env = new Environment(200, 200, [20, 100], [180, 100]);
  env.addRect(55, 0, 14, 145);
  env.addRect(100, 55, 14, 145);
  env.addRect(145, 0, 14, 145);
  return env;
}

export function buildNarrowGapEnvironment() {
  const env = new Environment(200, 200, [25, 100], [175, 100]);
  env.addRect(90, 0, 20, 88);
  env.addRect(90, 112, 20, 88);
  env.addCircle(55, 65, 14);
  env.addCircle(145, 135, 14);
  return env;
}
