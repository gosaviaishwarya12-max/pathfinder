import { MinHeap } from './environment';

export const DEFAULT_GRID_ROWS = 20;
export const DEFAULT_GRID_COLS = 34;

export function createGrid(rows = DEFAULT_GRID_ROWS, cols = DEFAULT_GRID_COLS) {
  const grid = [];
  for (let r = 0; r < rows; r++) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      row.push({
        row: r,
        col: c,
        isWall: false,
        weight: 1,
      });
    }
    grid.push(row);
  }
  return grid;
}

export function generateRandomGridMap(
  rows = DEFAULT_GRID_ROWS,
  cols = DEFAULT_GRID_COLS,
  density = 0.26,
  start = { row: Math.floor(rows / 2), col: 3 },
  end = { row: Math.floor(rows / 2), col: cols - 4 }
) {
  const grid = createGrid(rows, cols);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if ((r === start.row && c === start.col) || (r === end.row && c === end.col)) continue;
      if (Math.random() < density) {
        grid[r][c].isWall = true;
      }
    }
  }
  return grid;
}

/**
 * Generates a solvable maze using recursive division with random doorways.
 */
export function generateMazeGrid(
  rows = DEFAULT_GRID_ROWS,
  cols = DEFAULT_GRID_COLS,
  start = { row: 1, col: 1 },
  end = { row: rows - 2, col: cols - 2 }
) {
  const grid = createGrid(rows, cols);

  // Outer border walls
  for (let r = 0; r < rows; r++) {
    grid[r][0].isWall = true;
    grid[r][cols - 1].isWall = true;
  }
  for (let c = 0; c < cols; c++) {
    grid[0][c].isWall = true;
    grid[rows - 1][c].isWall = true;
  }

  function divide(rStart, rEnd, cStart, cEnd, orientation) {
    const height = rEnd - rStart + 1;
    const width = cEnd - cStart + 1;
    if (height < 3 || width < 3) return;

    const horizontal =
      orientation === 'H' || (orientation === 'AUTO' && height >= width);

    if (horizontal) {
      const possibleRows = [];
      for (let r = rStart + 1; r <= rEnd - 1; r += 2) possibleRows.push(r);
      if (possibleRows.length === 0) return;
      const wallRow = possibleRows[Math.floor(Math.random() * possibleRows.length)];

      const possibleCols = [];
      for (let c = cStart; c <= cEnd; c += 2) possibleCols.push(c);
      const passageCol =
        possibleCols[Math.floor(Math.random() * possibleCols.length)] ?? cStart;

      for (let c = cStart; c <= cEnd; c++) {
        if (c !== passageCol) grid[wallRow][c].isWall = true;
      }

      divide(rStart, wallRow - 1, cStart, cEnd, 'AUTO');
      divide(wallRow + 1, rEnd, cStart, cEnd, 'AUTO');
    } else {
      const possibleCols = [];
      for (let c = cStart + 1; c <= cEnd - 1; c += 2) possibleCols.push(c);
      if (possibleCols.length === 0) return;
      const wallCol = possibleCols[Math.floor(Math.random() * possibleCols.length)];

      const possibleRows = [];
      for (let r = rStart; r <= rEnd; r += 2) possibleRows.push(r);
      const passageRow =
        possibleRows[Math.floor(Math.random() * possibleRows.length)] ?? rStart;

      for (let r = rStart; r <= rEnd; r++) {
        if (r !== passageRow) grid[r][wallCol].isWall = true;
      }

      divide(rStart, rEnd, cStart, wallCol - 1, 'AUTO');
      divide(rStart, rEnd, wallCol + 1, cEnd, 'AUTO');
    }
  }

  divide(1, rows - 2, 1, cols - 2, 'AUTO');

  // Guarantee start and end cells and an immediate neighbor are open
  const clearCell = (pt) => {
    if (pt && pt.row >= 0 && pt.row < rows && pt.col >= 0 && pt.col < cols) {
      grid[pt.row][pt.col].isWall = false;
    }
  };
  clearCell(start);
  clearCell(end);

  return grid;
}

const DIRS_4 = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
];

const DIRS_8 = [
  [-1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, -1],
];

function gridHeuristic(r1, c1, r2, c2, allowDiagonal, kind = 'euclidean') {
  const dr = Math.abs(r1 - r2);
  const dc = Math.abs(c1 - c2);
  if (!allowDiagonal || kind === 'manhattan') return dr + dc;
  if (kind === 'chebyshev') return Math.max(dr, dc);
  return Math.hypot(dr, dc);
}

/**
 * Runs a fast discrete grid search (BFS, DFS, Dijkstra, A*, Greedy) using MinHeap.
 */
export function runGridAlgorithm(grid, start, end, algorithm = 'ASTAR', opts = {}) {
  const { allowDiagonal = false, heuristicKind = 'euclidean' } = opts;

  if (!grid || grid.length === 0 || !start || !end) {
    return {
      success: false,
      visitedOrder: [],
      path: [],
      planningTime: 0,
      nodesExplored: 0,
      pathLength: 0,
    };
  }

  const rows = grid.length;
  const cols = grid[0].length;
  const t0 = performance.now();

  if (grid[start.row]?.[start.col]?.isWall || grid[end.row]?.[end.col]?.isWall) {
    return {
      success: false,
      visitedOrder: [],
      path: [],
      planningTime: performance.now() - t0,
      nodesExplored: 0,
      pathLength: 0,
    };
  }

  const key = (r, c) => `${r},${c}`;
  const startKey = key(start.row, start.col);
  const endKey = key(end.row, end.col);
  const dirs = allowDiagonal ? DIRS_8 : DIRS_4;

  const visitedOrder = [];
  const closed = new Set();
  const parent = new Map();
  let found = false;

  if (algorithm === 'BFS' || algorithm === 'DFS') {
    const frontier = [[start.row, start.col]];
    const seen = new Set([startKey]);

    while (frontier.length > 0) {
      const [r, c] = algorithm === 'BFS' ? frontier.shift() : frontier.pop();
      const ck = key(r, c);
      if (closed.has(ck)) continue;
      closed.add(ck);
      visitedOrder.push({ row: r, col: c });

      if (ck === endKey) {
        found = true;
        break;
      }

      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        if (grid[nr][nc].isWall) continue;
        if (dr !== 0 && dc !== 0 && grid[r][nc].isWall && grid[nr][c].isWall) continue;

        const nk = key(nr, nc);
        if (closed.has(nk)) continue;
        if (algorithm === 'BFS' && seen.has(nk)) continue;

        if (algorithm === 'BFS') {
          seen.add(nk);
          parent.set(nk, [r, c]);
          frontier.push([nr, nc]);
        } else {
          if (!parent.has(nk)) parent.set(nk, [r, c]);
          frontier.push([nr, nc]);
        }
      }
    }
  } else {
    const heap = new MinHeap();
    const gScore = new Map([[startKey, 0]]);
    heap.push([0, [start.row, start.col]]);

    while (heap.size > 0) {
      const [, [r, c]] = heap.pop();
      const ck = key(r, c);
      if (closed.has(ck)) continue;
      closed.add(ck);
      visitedOrder.push({ row: r, col: c });

      if (ck === endKey) {
        found = true;
        break;
      }

      const currentG = gScore.get(ck);
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        if (grid[nr][nc].isWall) continue;
        if (dr !== 0 && dc !== 0 && grid[r][nc].isWall && grid[nr][c].isWall) continue;

        const nk = key(nr, nc);
        if (closed.has(nk)) continue;

        const stepCost = Math.hypot(dr, dc) * (grid[nr][nc].weight || 1);
        const tentativeG = currentG + stepCost;
        const prevG = gScore.has(nk) ? gScore.get(nk) : Infinity;

        if (tentativeG < prevG) {
          gScore.set(nk, tentativeG);
          parent.set(nk, [r, c]);
          let priority = tentativeG;
          if (algorithm === 'ASTAR') {
            priority =
              tentativeG +
              gridHeuristic(nr, nc, end.row, end.col, allowDiagonal, heuristicKind);
          } else if (algorithm === 'GREEDY') {
            priority = gridHeuristic(nr, nc, end.row, end.col, allowDiagonal, heuristicKind);
          }
          heap.push([priority, [nr, nc]]);
        }
      }
    }
  }

  const planningTime = performance.now() - t0;
  if (!found) {
    return {
      success: false,
      visitedOrder,
      path: [],
      planningTime,
      nodesExplored: visitedOrder.length,
      pathLength: 0,
    };
  }

  const path = [];
  let cur = [end.row, end.col];
  while (cur) {
    path.push({ row: cur[0], col: cur[1] });
    if (cur[0] === start.row && cur[1] === start.col) break;
    cur = parent.get(key(cur[0], cur[1]));
  }
  path.reverse();

  let length = 0;
  for (let i = 0; i < path.length - 1; i++) {
    length += Math.hypot(path[i + 1].row - path[i].row, path[i + 1].col - path[i].col);
  }

  return {
    success: true,
    visitedOrder,
    path,
    planningTime,
    nodesExplored: visitedOrder.length,
    pathLength: length,
  };
}
