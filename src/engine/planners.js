import { dist, makeRng, MinHeap } from './environment';

const NEIGHBORS_8 = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

const NEIGHBORS_4 = [
  [-1, 0], [0, -1], [0, 1], [1, 0],
];

function heuristicValue(a, b, kind) {
  const [r1, c1] = a;
  const [r2, c2] = b;
  const dr = Math.abs(r1 - r2);
  const dc = Math.abs(c1 - c2);
  if (kind === 'manhattan') return dr + dc;
  if (kind === 'chebyshev') return Math.max(dr, dc);
  return Math.hypot(dr, dc);
}

/**
 * Rapidly-exploring Random Tree (RRT) in continuous 2D space.
 */
export function rrtPlan(env, opts = {}) {
  const {
    stepSize = 8,
    maxIterations = 8000,
    goalThreshold = 10,
    goalSampleRate = 0.08,
    robotRadius = 5,
    seed = null,
  } = opts;

  if (stepSize <= 0) throw new Error(`stepSize must be > 0, got ${stepSize}`);
  if (maxIterations <= 0) throw new Error(`maxIterations must be > 0, got ${maxIterations}`);
  if (goalThreshold <= 0) throw new Error(`goalThreshold must be > 0, got ${goalThreshold}`);
  if (robotRadius < 0) throw new Error(`robotRadius must be >= 0, got ${robotRadius}`);
  if (goalSampleRate < 0 || goalSampleRate > 1) throw new Error('goalSampleRate must be in [0,1]');

  const rng = makeRng(seed);
  const t0 = performance.now();

  const startNode = { x: env.start[0], y: env.start[1], parent: null };
  const nodes = [startNode];

  if (
    env.pointInCollision(env.start[0], env.start[1], robotRadius) ||
    env.pointInCollision(env.goal[0], env.goal[1], robotRadius)
  ) {
    return {
      success: false,
      path: null,
      treeNodes: nodes,
      planningTime: performance.now() - t0,
      iterations: 0,
      nodesExplored: nodes.length,
    };
  }

  // Quick direct line-of-sight check for instant path finding when unobstructed
  if (!env.segmentInCollision(env.start, env.goal, robotRadius)) {
    const directGoal = { x: env.goal[0], y: env.goal[1], parent: startNode };
    nodes.push(directGoal);
    return {
      success: true,
      path: [env.start.slice(), env.goal.slice()],
      treeNodes: nodes,
      planningTime: performance.now() - t0,
      iterations: 0,
      nodesExplored: nodes.length,
    };
  }

  let goalNode = null;
  let iterations = 0;

  for (let i = 0; i < maxIterations; i++) {
    iterations = i + 1;
    const sample = rng() < goalSampleRate ? env.goal : [rng() * env.width, rng() * env.height];

    let nearest = nodes[0];
    let best = dist([nearest.x, nearest.y], sample);
    for (let k = 1; k < nodes.length; k++) {
      const n = nodes[k];
      const d = dist([n.x, n.y], sample);
      if (d < best) {
        best = d;
        nearest = n;
      }
    }

    const theta = Math.atan2(sample[1] - nearest.y, sample[0] - nearest.x);
    const nx = nearest.x + stepSize * Math.cos(theta);
    const ny = nearest.y + stepSize * Math.sin(theta);

    if (env.pointInCollision(nx, ny, robotRadius)) continue;
    if (env.segmentInCollision([nearest.x, nearest.y], [nx, ny], robotRadius)) continue;

    const newNode = { x: nx, y: ny, parent: nearest };
    nodes.push(newNode);

    if (
      dist([nx, ny], env.goal) <= goalThreshold &&
      !env.segmentInCollision([nx, ny], env.goal, robotRadius)
    ) {
      goalNode = { x: env.goal[0], y: env.goal[1], parent: newNode };
      nodes.push(goalNode);
      break;
    }
  }

  const planningTime = performance.now() - t0;
  if (!goalNode) {
    return {
      success: false,
      path: null,
      treeNodes: nodes,
      planningTime,
      iterations,
      nodesExplored: nodes.length,
    };
  }

  const path = [];
  let n = goalNode;
  while (n) {
    path.push([n.x, n.y]);
    n = n.parent;
  }
  path.reverse();

  return {
    success: true,
    path,
    treeNodes: nodes,
    planningTime,
    iterations,
    nodesExplored: nodes.length,
  };
}

/**
 * Asymptotically optimal RRT* in continuous 2D space with parent selection and rewiring.
 */
export function rrtStarPlan(env, opts = {}) {
  const {
    stepSize = 8,
    maxIterations = 2500,
    goalThreshold = 10,
    goalSampleRate = 0.08,
    robotRadius = 5,
    rewireRadius = 25,
    seed = null,
  } = opts;

  if (stepSize <= 0) throw new Error(`stepSize must be > 0, got ${stepSize}`);
  if (maxIterations <= 0) throw new Error(`maxIterations must be > 0, got ${maxIterations}`);
  if (goalThreshold <= 0) throw new Error(`goalThreshold must be > 0, got ${goalThreshold}`);
  if (robotRadius < 0) throw new Error(`robotRadius must be >= 0, got ${robotRadius}`);
  if (rewireRadius <= 0) throw new Error(`rewireRadius must be > 0, got ${rewireRadius}`);

  const rng = makeRng(seed);
  const t0 = performance.now();

  const startNode = { x: env.start[0], y: env.start[1], parent: null, children: [] };
  const nodes = [startNode];
  const costs = new Map([[startNode, 0]]);

  if (
    env.pointInCollision(env.start[0], env.start[1], robotRadius) ||
    env.pointInCollision(env.goal[0], env.goal[1], robotRadius)
  ) {
    return {
      success: false,
      path: null,
      treeNodes: nodes,
      planningTime: performance.now() - t0,
      iterations: 0,
      nodesExplored: nodes.length,
    };
  }

  let bestGoalNode = null;
  let bestGoalCost = Infinity;
  let iterations = 0;

  // Propagate cost deltas down the subtree when a node is rewired
  function updateSubtreeCosts(root, delta) {
    const stack = [...root.children];
    while (stack.length > 0) {
      const child = stack.pop();
      costs.set(child, costs.get(child) + delta);
      for (const gc of child.children) stack.push(gc);
    }
  }

  for (let i = 0; i < maxIterations; i++) {
    iterations = i + 1;
    const sample = rng() < goalSampleRate ? env.goal : [rng() * env.width, rng() * env.height];

    let nearest = nodes[0];
    let best = dist([nearest.x, nearest.y], sample);
    for (let k = 1; k < nodes.length; k++) {
      const n = nodes[k];
      const d = dist([n.x, n.y], sample);
      if (d < best) {
        best = d;
        nearest = n;
      }
    }

    const theta = Math.atan2(sample[1] - nearest.y, sample[0] - nearest.x);
    const nx = nearest.x + stepSize * Math.cos(theta);
    const ny = nearest.y + stepSize * Math.sin(theta);
    const newPt = [nx, ny];

    if (env.pointInCollision(nx, ny, robotRadius)) continue;
    if (env.segmentInCollision([nearest.x, nearest.y], newPt, robotRadius)) continue;

    const nearNodes = nodes.filter((n) => dist([n.x, n.y], newPt) <= rewireRadius);
    if (nearNodes.length === 0) nearNodes.push(nearest);

    let bestParent = nearest;
    let bestCost = costs.get(nearest) + dist([nearest.x, nearest.y], newPt);

    for (const cand of nearNodes) {
      if (env.segmentInCollision([cand.x, cand.y], newPt, robotRadius)) continue;
      const c = costs.get(cand) + dist([cand.x, cand.y], newPt);
      if (c < bestCost) {
        bestCost = c;
        bestParent = cand;
      }
    }

    const newNode = { x: nx, y: ny, parent: bestParent, children: [] };
    bestParent.children.push(newNode);
    nodes.push(newNode);
    costs.set(newNode, bestCost);

    for (const cand of nearNodes) {
      if (cand === bestParent) continue;
      if (env.segmentInCollision([cand.x, cand.y], newPt, robotRadius)) continue;
      const rewiredCost = bestCost + dist(newPt, [cand.x, cand.y]);
      const oldCost = costs.get(cand);
      if (rewiredCost < oldCost) {
        if (cand.parent) {
          cand.parent.children = cand.parent.children.filter((c) => c !== cand);
        }
        cand.parent = newNode;
        newNode.children.push(cand);
        costs.set(cand, rewiredCost);
        updateSubtreeCosts(cand, rewiredCost - oldCost);
      }
    }

    const dGoal = dist(newPt, env.goal);
    if (dGoal <= goalThreshold && !env.segmentInCollision(newPt, env.goal, robotRadius)) {
      const candidateCost = bestCost + dGoal;
      if (candidateCost < bestGoalCost) {
        bestGoalCost = candidateCost;
        bestGoalNode = { x: env.goal[0], y: env.goal[1], parent: newNode, children: [] };
      }
    }
  }

  const planningTime = performance.now() - t0;
  if (!bestGoalNode) {
    return {
      success: false,
      path: null,
      treeNodes: nodes,
      planningTime,
      iterations,
      nodesExplored: nodes.length,
    };
  }

  nodes.push(bestGoalNode);
  const path = [];
  let n = bestGoalNode;
  while (n) {
    path.push([n.x, n.y]);
    n = n.parent;
  }
  path.reverse();

  return {
    success: true,
    path,
    treeNodes: nodes,
    planningTime,
    iterations,
    nodesExplored: nodes.length,
  };
}

/**
 * Shortcut path smoother removing redundant intermediate waypoints without collisions.
 */
export function smoothPath(env, path, robotRadius = 5, maxChecks = 200) {
  if (!path) return path;
  if (robotRadius < 0) throw new Error(`robotRadius must be >= 0, got ${robotRadius}`);
  if (path.length < 3) return path.slice();

  let p = path.slice();
  let improved = true;
  let checks = 0;

  while (improved && checks < maxChecks) {
    improved = false;
    let i = 0;
    while (i < p.length - 2) {
      let j = p.length - 1;
      let connected = false;
      while (j > i + 1) {
        checks++;
        if (!env.segmentInCollision(p[i], p[j], robotRadius)) {
          p = p.slice(0, i + 1).concat(p.slice(j));
          connected = true;
          improved = true;
          break;
        }
        j--;
      }
      if (!connected) i++;
    }
  }
  return p;
}

/**
 * Unified rasterized-grid search over an Environment for A*, Dijkstra, Greedy, BFS, and DFS.
 */
export function gridSearchPlan(env, algo = 'ASTAR', opts = {}) {
  const {
    resolution = 5,
    heuristicKind = 'euclidean',
    robotRadius = 5,
    allowDiagonal = true,
  } = opts;

  if (resolution <= 0) throw new Error(`resolution must be > 0, got ${resolution}`);
  if (!['euclidean', 'manhattan', 'chebyshev'].includes(heuristicKind)) {
    throw new Error(`invalid heuristic ${heuristicKind}`);
  }
  if (robotRadius < 0) throw new Error(`robotRadius must be >= 0, got ${robotRadius}`);
  if (resolution > Math.min(env.width, env.height)) {
    throw new Error(`resolution (${resolution}) is larger than the environment (${env.width}x${env.height})`);
  }

  const t0 = performance.now();
  const { grid, cols, rows } = env.toGrid(resolution, robotRadius);

  const toCell = (pt) => {
    let col = Math.floor(pt[0] / resolution);
    let row = Math.floor(pt[1] / resolution);
    col = Math.min(Math.max(col, 0), cols - 1);
    row = Math.min(Math.max(row, 0), rows - 1);
    return [row, col];
  };
  const toWorld = (cell) => [
    cell[1] * resolution + resolution / 2,
    cell[0] * resolution + resolution / 2,
  ];
  const key = (cell) => `${cell[0]},${cell[1]}`;

  const startCell = toCell(env.start);
  const goalCell = toCell(env.goal);
  const startKey = key(startCell);
  const goalKey = key(goalCell);

  if (
    grid[startCell[0]][startCell[1]] === 1 ||
    grid[goalCell[0]][goalCell[1]] === 1 ||
    env.pointInCollision(env.start[0], env.start[1], robotRadius) ||
    env.pointInCollision(env.goal[0], env.goal[1], robotRadius)
  ) {
    return {
      success: false,
      path: null,
      visitedCells: new Set(),
      visitedOrder: [],
      planningTime: performance.now() - t0,
      nodesExplored: 0,
      resolution,
    };
  }

  const dirs = allowDiagonal ? NEIGHBORS_8 : NEIGHBORS_4;
  const cameFrom = new Map();
  const visitedOrder = [];
  const closed = new Set();
  let nodesExplored = 0;

  if (algo === 'BFS' || algo === 'DFS') {
    const frontier = [startCell];
    const seen = new Set([startKey]);

    while (frontier.length > 0) {
      const current = algo === 'BFS' ? frontier.shift() : frontier.pop();
      const ck = key(current);
      if (closed.has(ck)) continue;
      closed.add(ck);
      visitedOrder.push(ck);
      nodesExplored++;

      if (ck === goalKey) break;

      const [r, c] = current;
      const currentWorld = toWorld(current);
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        if (grid[nr][nc] === 1) continue;
        const neighbor = [nr, nc];
        const nk = key(neighbor);
        if (closed.has(nk)) continue;
        if (algo === 'BFS' && seen.has(nk)) continue;

        if (dr !== 0 && dc !== 0 && grid[r][nc] === 1 && grid[nr][c] === 1) continue;
        if (env.segmentInCollision(currentWorld, toWorld(neighbor), robotRadius)) continue;

        if (algo === 'BFS') {
          seen.add(nk);
          cameFrom.set(nk, current);
          frontier.push(neighbor);
        } else {
          if (!cameFrom.has(nk)) cameFrom.set(nk, current);
          frontier.push(neighbor);
        }
      }
    }
  } else {
    const heap = new MinHeap();
    heap.push([0, startCell]);
    const gScore = new Map([[startKey, 0]]);

    while (heap.size > 0) {
      const [, current] = heap.pop();
      const ck = key(current);
      if (closed.has(ck)) continue;
      closed.add(ck);
      visitedOrder.push(ck);
      nodesExplored++;

      if (ck === goalKey) break;

      const [r, c] = current;
      const currentWorld = toWorld(current);
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        if (grid[nr][nc] === 1) continue;
        const neighbor = [nr, nc];
        const nk = key(neighbor);
        if (closed.has(nk)) continue;

        if (dr !== 0 && dc !== 0 && grid[r][nc] === 1 && grid[nr][c] === 1) continue;
        if (env.segmentInCollision(currentWorld, toWorld(neighbor), robotRadius)) continue;

        const stepCost = Math.hypot(dr, dc);
        const tentativeG = gScore.get(ck) + stepCost;
        const prevG = gScore.has(nk) ? gScore.get(nk) : Infinity;

        if (tentativeG < prevG) {
          cameFrom.set(nk, current);
          gScore.set(nk, tentativeG);
          let priority = tentativeG;
          if (algo === 'ASTAR') {
            priority = tentativeG + heuristicValue(neighbor, goalCell, heuristicKind);
          } else if (algo === 'GREEDY') {
            priority = heuristicValue(neighbor, goalCell, heuristicKind);
          }
          heap.push([priority, neighbor]);
        }
      }
    }
  }

  const planningTime = performance.now() - t0;
  if (!closed.has(goalKey)) {
    return {
      success: false,
      path: null,
      visitedCells: closed,
      visitedOrder,
      planningTime,
      nodesExplored,
      resolution,
    };
  }

  const pathCells = [goalCell];
  let node = goalCell;
  while (key(node) !== startKey) {
    node = cameFrom.get(key(node));
    if (!node) break;
    pathCells.push(node);
  }
  pathCells.reverse();

  const pathWorld = pathCells.map(toWorld);
  pathWorld[0] = env.start.slice();
  pathWorld[pathWorld.length - 1] = env.goal.slice();

  return {
    success: true,
    path: pathWorld,
    visitedCells: closed,
    visitedOrder,
    planningTime,
    nodesExplored,
    resolution,
  };
}

export function astarPlan(env, opts = {}) {
  return gridSearchPlan(env, 'ASTAR', opts);
}

export function dijkstraPlan(env, opts = {}) {
  return gridSearchPlan(env, 'DIJKSTRA', opts);
}

export function bfsPlan(env, opts = {}) {
  return gridSearchPlan(env, 'BFS', opts);
}

export function dfsPlan(env, opts = {}) {
  return gridSearchPlan(env, 'DFS', opts);
}

export function greedyPlan(env, opts = {}) {
  return gridSearchPlan(env, 'GREEDY', opts);
}
