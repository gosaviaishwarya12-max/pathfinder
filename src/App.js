import React, { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import {
  buildCorridorEnvironment,
  buildDemoEnvironment,
  buildNarrowGapEnvironment,
  pathLength,
} from './engine/environment';
import {
  astarPlan,
  bfsPlan,
  dfsPlan,
  dijkstraPlan,
  greedyPlan,
  rrtPlan,
  rrtStarPlan,
  smoothPath,
} from './engine/planners';
import {
  createGrid,
  DEFAULT_GRID_COLS,
  DEFAULT_GRID_ROWS,
  generateMazeGrid,
  generateRandomGridMap,
  runGridAlgorithm,
} from './engine/gridPlanners';
import { algoDisplayName, explainComparison } from './engine/assistant';
import CanvasWorkspace from './components/CanvasWorkspace';
import GridWorkspace from './components/GridWorkspace';
import AiAssistant from './components/AiAssistant';
import AboutModal from './components/AboutModal';

const CANVAS_ALGOS = ['RRT', 'RRTSTAR', 'ASTAR', 'DIJKSTRA', 'BFS', 'DFS', 'GREEDY'];
const GRID_ALGOS = ['ASTAR', 'DIJKSTRA', 'BFS', 'DFS', 'GREEDY'];

const ALGO_TAGLINE = {
  RRT: 'Sampling tree',
  RRTSTAR: 'Optimal rewire',
  ASTAR: 'Heuristic best',
  DIJKSTRA: 'Shortest cost',
  BFS: 'Breadth-first',
  DFS: 'Depth-first',
  GREEDY: 'Fast heuristic',
};

function resamplePath(path, step = 2.5) {
  if (!path || path.length === 0) return [];
  const out = [path[0]];
  for (let i = 0; i < path.length - 1; i++) {
    const [x0, y0] = path[i];
    const [x1, y1] = path[i + 1];
    const segLen = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(1, Math.floor(segLen / step));
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      out.push([x0 + t * (x1 - x0), y0 + t * (y1 - y0)]);
    }
  }
  return out;
}

export default function App() {
  const [workspace, setWorkspace] = useState('canvas'); // 'canvas' | 'grid'
  const [quickMode, setQuickMode] = useState(true);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [hoverCoord, setHoverCoord] = useState({ label: 'x: —  y: —' });
  const [aiMode, setAiMode] = useState('local'); // 'local' | 'live' | 'thinking'

  // ---- Canvas (2D Robotics) State ----
  const [env, setEnv] = useState(() => buildDemoEnvironment());
  const [canvasAlgo, setCanvasAlgo] = useState('RRT');
  const [canvasClickMode, setCanvasClickMode] = useState('start');
  const [obstacleSize, setObstacleSize] = useState(20);
  const [canvasParams, setCanvasParams] = useState({
    stepSize: 8,
    maxIterations: 8000,
    starIterations: 2500,
    goalThreshold: 10,
    rewireRadius: 25,
    robotRadius: 5,
    resolution: 5,
    heuristicKind: 'euclidean',
    allowDiagonal: true,
  });
  const [canvasResult, setCanvasResult] = useState(null);
  const [canvasLastAlgo, setCanvasLastAlgo] = useState(null);
  const [robotPos, setRobotPos] = useState(null);
  const canvasAnimRef = useRef(null);

  // ---- Grid Studio (PathMind) State ----
  const [grid, setGrid] = useState(() => createGrid(DEFAULT_GRID_ROWS, DEFAULT_GRID_COLS));
  const [gridStart, setGridStart] = useState({ row: 10, col: 4 });
  const [gridEnd, setGridEnd] = useState({ row: 10, col: 29 });
  const [gridAlgo, setGridAlgo] = useState('ASTAR');
  const [gridClickMode, setGridClickMode] = useState('wall');
  const [gridSpeed, setGridSpeed] = useState(80);
  const [gridDiagonal, setGridDiagonal] = useState(false);
  const [gridHeuristic, setGridHeuristic] = useState('euclidean');
  const [gridVisitedSet, setGridVisitedSet] = useState(() => new Set());
  const [gridPathSet, setGridPathSet] = useState(() => new Set());
  const [gridResult, setGridResult] = useState(null);
  const [gridLastAlgo, setGridLastAlgo] = useState(null);
  const gridAnimRef = useRef({ raf: null, token: 0 });

  // ---- Shared Telemetry / Status / Comparison ----
  const [statusMsg, setStatusMsg] = useState(null); // { text, kind }
  const [compareData, setCompareData] = useState(null); // { columns, results, explanation }

  const cancelAnimations = useCallback(() => {
    if (canvasAnimRef.current) {
      cancelAnimationFrame(canvasAnimRef.current);
      canvasAnimRef.current = null;
    }
    gridAnimRef.current.token += 1;
    if (gridAnimRef.current.raf) {
      cancelAnimationFrame(gridAnimRef.current.raf);
      gridAnimRef.current.raf = null;
    }
  }, []);

  useEffect(() => () => cancelAnimations(), [cancelAnimations]);

  // ---- Canvas Planner Execution ----
  const executeCanvasAlgo = useCallback((targetEnv, algoName, params) => {
    if (algoName === 'RRT') {
      return rrtPlan(targetEnv, {
        stepSize: params.stepSize,
        maxIterations: params.maxIterations,
        goalThreshold: params.goalThreshold,
        robotRadius: params.robotRadius,
      });
    }
    if (algoName === 'RRTSTAR') {
      return rrtStarPlan(targetEnv, {
        stepSize: params.stepSize,
        maxIterations: params.starIterations,
        goalThreshold: params.goalThreshold,
        rewireRadius: params.rewireRadius,
        robotRadius: params.robotRadius,
      });
    }
    const gridOpts = {
      resolution: params.resolution,
      heuristicKind: params.heuristicKind,
      robotRadius: params.robotRadius,
      allowDiagonal: params.allowDiagonal,
    };
    if (algoName === 'ASTAR') return astarPlan(targetEnv, gridOpts);
    if (algoName === 'DIJKSTRA') return dijkstraPlan(targetEnv, gridOpts);
    if (algoName === 'BFS') return bfsPlan(targetEnv, gridOpts);
    if (algoName === 'DFS') return dfsPlan(targetEnv, gridOpts);
    if (algoName === 'GREEDY') return greedyPlan(targetEnv, gridOpts);
    return astarPlan(targetEnv, gridOpts);
  }, []);

  const animateCanvasRobot = useCallback((path) => {
    if (canvasAnimRef.current) cancelAnimationFrame(canvasAnimRef.current);
    const frames = resamplePath(path, 2.5);
    if (frames.length === 0) return;

    let i = 0;
    const totalMs = 2000;
    const perFrameMs = Math.max(8, totalMs / frames.length);
    let lastTime = performance.now();

    function step(now) {
      if (now - lastTime >= perFrameMs) {
        setRobotPos(frames[i]);
        i++;
        lastTime = now;
      }
      if (i < frames.length) {
        canvasAnimRef.current = requestAnimationFrame(step);
      } else {
        setRobotPos(frames[frames.length - 1]);
        canvasAnimRef.current = null;
      }
    }
    canvasAnimRef.current = requestAnimationFrame(step);
  }, []);

  const runCanvasPlanner = useCallback(
    (algoOverride = null, envOverride = null, forceInstant = null) => {
      cancelAnimations();
      const targetEnv = envOverride || env;
      const algo = algoOverride || canvasAlgo;
      const instant = forceInstant !== null ? forceInstant : quickMode;

      let res;
      try {
        res = executeCanvasAlgo(targetEnv, algo, canvasParams);
      } catch (e) {
        setStatusMsg({ text: `Invalid parameters: ${e.message}`, kind: 'error' });
        return null;
      }

      setCanvasResult(res);
      setCanvasLastAlgo(algo);

      if (!res.success) {
        setRobotPos(null);
        setStatusMsg({
          text: 'No collision-free path found. Try more iterations, a smaller robot radius, or fewer obstacles.',
          kind: 'warn',
        });
      } else {
        setStatusMsg({
          text: `${algoDisplayName(algo)} solved in ${res.planningTime.toFixed(2)} ms (${pathLength(res.path).toFixed(1)} units)`,
          kind: 'info',
        });
        if (instant) {
          setRobotPos(res.path[res.path.length - 1]);
        } else {
          animateCanvasRobot(res.path);
        }
      }
      return res;
    },
    [animateCanvasRobot, cancelAnimations, canvasAlgo, canvasParams, env, executeCanvasAlgo, quickMode]
  );

  // ---- Grid Planner Execution ----
  const runGridPlanner = useCallback(
    (algoOverride = null, gridOverride = null, startOverride = null, endOverride = null, forceInstant = null) => {
      cancelAnimations();
      const targetGrid = gridOverride || grid;
      const s = startOverride || gridStart;
      const e = endOverride || gridEnd;
      const algo = algoOverride || gridAlgo;
      const instant = forceInstant !== null ? forceInstant : quickMode;

      if (!s || !e) {
        setStatusMsg({ text: 'Place both Start and Goal cells first.', kind: 'warn' });
        return null;
      }

      const res = runGridAlgorithm(targetGrid, s, e, algo, {
        allowDiagonal: gridDiagonal,
        heuristicKind: gridHeuristic,
      });

      setGridResult(res);
      setGridLastAlgo(algo);

      if (instant) {
        setGridVisitedSet(new Set(res.visitedOrder.map((p) => `${p.row},${p.col}`)));
        setGridPathSet(new Set(res.path.map((p) => `${p.row},${p.col}`)));
        setStatusMsg(
          res.success
            ? {
                text: `${algoDisplayName(algo)} solved in ${res.planningTime.toFixed(2)} ms • Visited ${res.nodesExplored} cells • Length ${res.pathLength.toFixed(1)}`,
                kind: 'info',
              }
            : {
                text: 'No path exists between Start and Goal — walls block all routes.',
                kind: 'warn',
              }
        );
        return res;
      }

      const token = gridAnimRef.current.token;
      setGridVisitedSet(new Set());
      setGridPathSet(new Set());
      setStatusMsg(null);

      const totalVisited = res.visitedOrder.length;
      const batchSize = Math.max(1, Math.ceil((gridSpeed / 15) ** 1.4));
      let vIdx = 0;
      let pIdx = 0;
      const vSet = new Set();
      const pSet = new Set();

      function tick() {
        if (gridAnimRef.current.token !== token) return;

        if (vIdx < totalVisited) {
          const endSlice = Math.min(vIdx + batchSize, totalVisited);
          for (let i = vIdx; i < endSlice; i++) {
            const cell = res.visitedOrder[i];
            vSet.add(`${cell.row},${cell.col}`);
          }
          vIdx = endSlice;
          setGridVisitedSet(new Set(vSet));
          gridAnimRef.current.raf = requestAnimationFrame(tick);
        } else if (res.success && pIdx < res.path.length) {
          const endPath = Math.min(pIdx + Math.max(1, Math.ceil(batchSize / 2)), res.path.length);
          for (let i = pIdx; i < endPath; i++) {
            const cell = res.path[i];
            pSet.add(`${cell.row},${cell.col}`);
          }
          pIdx = endPath;
          setGridPathSet(new Set(pSet));
          gridAnimRef.current.raf = requestAnimationFrame(tick);
        } else {
          gridAnimRef.current.raf = null;
          setStatusMsg(
            res.success
              ? {
                  text: `${algoDisplayName(algo)} finished • Visited ${res.nodesExplored} cells • Length ${res.pathLength.toFixed(1)}`,
                  kind: 'info',
                }
              : {
                  text: 'No path exists between Start and Goal — walls block all routes.',
                  kind: 'warn',
                }
          );
        }
      }

      gridAnimRef.current.raf = requestAnimationFrame(tick);
      return res;
    },
    [cancelAnimations, grid, gridAlgo, gridDiagonal, gridEnd, gridHeuristic, gridSpeed, gridStart, quickMode]
  );

  // ---- Comparison Runner ----
  const runComparison = useCallback(() => {
    if (workspace === 'canvas') {
      const algos = ['RRT', 'RRTSTAR', 'ASTAR', 'DIJKSTRA', 'BFS', 'GREEDY'];
      const results = {};
      for (const a of algos) {
        try {
          const r =
            a === 'RRT'
              ? rrtPlan(env, {
                  stepSize: canvasParams.stepSize,
                  maxIterations: canvasParams.maxIterations,
                  goalThreshold: canvasParams.goalThreshold,
                  robotRadius: canvasParams.robotRadius,
                  seed: 42,
                })
              : a === 'RRTSTAR'
              ? rrtStarPlan(env, {
                  stepSize: canvasParams.stepSize,
                  maxIterations: canvasParams.starIterations,
                  goalThreshold: canvasParams.goalThreshold,
                  rewireRadius: canvasParams.rewireRadius,
                  robotRadius: canvasParams.robotRadius,
                  seed: 42,
                })
              : executeCanvasAlgo(env, a, canvasParams);

          results[a] = {
            success: r.success,
            pathLength: r.success ? pathLength(r.path) : null,
            time: r.planningTime,
            nodes: a === 'RRT' || a === 'RRTSTAR' ? r.treeNodes.length : r.nodesExplored,
          };
        } catch {
          results[a] = { success: false, pathLength: null, time: 0, nodes: 0 };
        }
      }
      const explanation = explainComparison(results);
      setCompareData({ columns: algos, results, explanation });
      return results;
    } else {
      const algos = ['ASTAR', 'DIJKSTRA', 'BFS', 'DFS', 'GREEDY'];
      const results = {};
      for (const a of algos) {
        const r = runGridAlgorithm(grid, gridStart, gridEnd, a, {
          allowDiagonal: gridDiagonal,
          heuristicKind: gridHeuristic,
        });
        results[a] = {
          success: r.success,
          pathLength: r.success ? r.pathLength : null,
          time: r.planningTime,
          nodes: r.nodesExplored,
        };
      }
      const explanation = explainComparison(results);
      setCompareData({ columns: algos, results, explanation });
      return results;
    }
  }, [canvasParams, env, executeCanvasAlgo, grid, gridDiagonal, gridEnd, gridHeuristic, gridStart, workspace]);

  // ---- Smooth Path Action (Canvas) ----
  const handleSmoothPath = useCallback(() => {
    if (workspace !== 'canvas' || !canvasResult || !canvasResult.success) {
      setStatusMsg({ text: 'Run a successful 2D Canvas plan before smoothing.', kind: 'warn' });
      return;
    }
    const smoothed = smoothPath(env, canvasResult.path, canvasParams.robotRadius);
    const updated = { ...canvasResult, path: smoothed };
    setCanvasResult(updated);
    setStatusMsg({
      text: `Smoothed path to ${smoothed.length} waypoints (${pathLength(smoothed).toFixed(1)} units).`,
      kind: 'info',
    });
  }, [canvasParams.robotRadius, canvasResult, env, workspace]);

  // ---- Canvas Interaction Handlers ----
  const handleCanvasAction = useCallback(
    (wx, wy, mode, size) => {
      cancelAnimations();
      const next = env.clone();
      try {
        if (mode === 'start') {
          next.start = [Math.round(wx * 10) / 10, Math.round(wy * 10) / 10];
        } else if (mode === 'goal') {
          next.goal = [Math.round(wx * 10) / 10, Math.round(wy * 10) / 10];
        } else if (mode === 'circle') {
          next.addCircle(wx, wy, size / 2);
        } else if (mode === 'rect') {
          next.addRect(wx - size / 2, wy - size / 2, size, size);
        } else if (mode === 'erase') {
          const removed = next.removeObstacleAt(wx, wy);
          if (!removed) {
            setStatusMsg({ text: 'No obstacle found at that location.', kind: 'warn' });
            return;
          }
        }
      } catch (e) {
        setStatusMsg({ text: e.message, kind: 'error' });
        return;
      }

      setEnv(next);
      setCompareData(null);

      if (quickMode && (mode === 'start' || mode === 'goal' || canvasResult)) {
        runCanvasPlanner(canvasAlgo, next, true);
      } else {
        setCanvasResult(null);
        setRobotPos(null);
        setStatusMsg(null);
      }
    },
    [cancelAnimations, canvasAlgo, canvasResult, env, quickMode, runCanvasPlanner]
  );

  const handleCanvasDragPoint = useCallback(
    (which, coords) => {
      const next = env.clone();
      if (which === 'start') next.start = coords;
      else next.goal = coords;
      setEnv(next);
      if (quickMode) {
        runCanvasPlanner(canvasAlgo, next, true);
      }
    },
    [canvasAlgo, env, quickMode, runCanvasPlanner]
  );

  // ---- Grid Interaction Handlers ----
  const handleGridCellInteract = useCallback(
    (r, c, mode) => {
      cancelAnimations();
      if (mode === 'start') {
        const nextStart = { row: r, col: c };
        const nextGrid = grid.map((row) => row.map((cell) => ({ ...cell })));
        nextGrid[r][c].isWall = false;
        setGridStart(nextStart);
        setGrid(nextGrid);
        if (quickMode) runGridPlanner(gridAlgo, nextGrid, nextStart, gridEnd, true);
        return;
      }
      if (mode === 'end') {
        const nextEnd = { row: r, col: c };
        const nextGrid = grid.map((row) => row.map((cell) => ({ ...cell })));
        nextGrid[r][c].isWall = false;
        setGridEnd(nextEnd);
        setGrid(nextGrid);
        if (quickMode) runGridPlanner(gridAlgo, nextGrid, gridStart, nextEnd, true);
        return;
      }

      if ((r === gridStart.row && c === gridStart.col) || (r === gridEnd.row && c === gridEnd.col)) {
        return;
      }

      const nextGrid = grid.map((row) => row.map((cell) => ({ ...cell })));
      nextGrid[r][c].isWall = mode === 'wall';
      setGrid(nextGrid);

      if (quickMode && gridResult) {
        runGridPlanner(gridAlgo, nextGrid, gridStart, gridEnd, true);
      } else {
        setGridVisitedSet(new Set());
        setGridPathSet(new Set());
        setGridResult(null);
      }
    },
    [cancelAnimations, grid, gridAlgo, gridEnd, gridResult, gridStart, quickMode, runGridPlanner]
  );

  const handleGridDragEndpoint = useCallback(
    (which, coords) => {
      const nextGrid = grid.map((row) => row.map((cell) => ({ ...cell })));
      nextGrid[coords.row][coords.col].isWall = false;
      setGrid(nextGrid);
      if (which === 'start') {
        setGridStart(coords);
        if (quickMode) runGridPlanner(gridAlgo, nextGrid, coords, gridEnd, true);
      } else {
        setGridEnd(coords);
        if (quickMode) runGridPlanner(gridAlgo, nextGrid, gridStart, coords, true);
      }
    },
    [grid, gridAlgo, gridEnd, gridStart, quickMode, runGridPlanner]
  );

  // ---- AI Assistant Integration ----
  const handleAiCommand = useCallback(
    (cmd) => {
      let targetWorkspace = cmd.workspace || workspace;
      if (cmd.algorithm && (cmd.algorithm === 'RRT' || cmd.algorithm === 'RRTSTAR')) {
        targetWorkspace = 'canvas';
      }
      if (cmd.action === 'generate_maze') {
        targetWorkspace = 'grid';
      }
      if (targetWorkspace !== workspace) {
        setWorkspace(targetWorkspace);
        setCompareData(null);
      }
      if (cmd.quickMode !== null && cmd.quickMode !== undefined) {
        setQuickMode(cmd.quickMode);
      }

      if (targetWorkspace === 'canvas') {
        const nextEnv = env.clone();
        const nextAlgo =
          cmd.algorithm && CANVAS_ALGOS.includes(cmd.algorithm) ? cmd.algorithm : canvasAlgo;
        if (cmd.algorithm && CANVAS_ALGOS.includes(cmd.algorithm)) setCanvasAlgo(cmd.algorithm);
        if (cmd.start) nextEnv.start = cmd.start;
        if (cmd.goal) nextEnv.goal = cmd.goal;

        if (cmd.action === 'add_random_obstacles') {
          nextEnv.addRandomObstacles(cmd.numObstacles || 5);
        } else if (cmd.action === 'clear_obstacles') {
          nextEnv.clearObstacles();
        } else if (cmd.action === 'demo_map') {
          const demo = buildDemoEnvironment();
          setEnv(demo);
          runCanvasPlanner(nextAlgo, demo, cmd.quickMode ?? quickMode);
          return 'Loaded the demo environment and planned a route.';
        }

        setEnv(nextEnv);

        if (cmd.action === 'compare') {
          setTimeout(() => runComparison(), 0);
          return 'Running side-by-side comparison across all 2D algorithms.';
        }

        if (cmd.action === 'smooth_path') {
          const res = runCanvasPlanner(nextAlgo, nextEnv, true);
          if (res && res.success) {
            const smoothed = smoothPath(nextEnv, res.path, canvasParams.robotRadius);
            setCanvasResult({ ...res, path: smoothed });
            return `Smoothed the path to ${smoothed.length} waypoints (${pathLength(smoothed).toFixed(1)} units).`;
          }
        }

        if (
          cmd.action === 'plan' ||
          cmd.algorithm ||
          cmd.start ||
          cmd.goal ||
          cmd.action === 'add_random_obstacles'
        ) {
          runCanvasPlanner(nextAlgo, nextEnv, cmd.quickMode ?? quickMode);
        } else {
          setCanvasResult(null);
          setRobotPos(null);
        }
        return cmd.reply;
      } else {
        let nextGrid = grid;
        const nextAlgo =
          cmd.algorithm && GRID_ALGOS.includes(cmd.algorithm) ? cmd.algorithm : gridAlgo;
        if (cmd.algorithm && GRID_ALGOS.includes(cmd.algorithm)) setGridAlgo(cmd.algorithm);

        if (cmd.action === 'generate_maze') {
          nextGrid = generateMazeGrid(DEFAULT_GRID_ROWS, DEFAULT_GRID_COLS, gridStart, gridEnd);
          setGrid(nextGrid);
        } else if (cmd.action === 'add_random_obstacles') {
          nextGrid = generateRandomGridMap(DEFAULT_GRID_ROWS, DEFAULT_GRID_COLS, 0.25, gridStart, gridEnd);
          setGrid(nextGrid);
        } else if (cmd.action === 'clear_obstacles') {
          nextGrid = createGrid(DEFAULT_GRID_ROWS, DEFAULT_GRID_COLS);
          setGrid(nextGrid);
        }

        if (cmd.action === 'compare') {
          setTimeout(() => runComparison(), 0);
          return 'Running Grid Studio benchmark across A*, Dijkstra, BFS, DFS, and Greedy.';
        }

        if (
          cmd.action === 'plan' ||
          cmd.action === 'generate_maze' ||
          cmd.action === 'add_random_obstacles' ||
          cmd.algorithm
        ) {
          runGridPlanner(nextAlgo, nextGrid, gridStart, gridEnd, cmd.quickMode ?? quickMode);
        } else {
          setGridVisitedSet(new Set());
          setGridPathSet(new Set());
          setGridResult(null);
        }
        return cmd.reply;
      }
    },
    [
      canvasAlgo,
      canvasParams.robotRadius,
      env,
      grid,
      gridAlgo,
      gridEnd,
      gridStart,
      quickMode,
      runCanvasPlanner,
      runComparison,
      runGridPlanner,
      workspace,
    ]
  );

  const handleAiExplainRequest = useCallback(() => {
    if (workspace === 'canvas') {
      if (!canvasResult) return null;
      return {
        algorithm: canvasLastAlgo || canvasAlgo,
        summary: {
          success: canvasResult.success,
          path_length: canvasResult.success ? Number(pathLength(canvasResult.path).toFixed(2)) : null,
          planning_time_ms: Number(canvasResult.planningTime.toFixed(2)),
          nodes:
            canvasLastAlgo === 'RRT' || canvasLastAlgo === 'RRTSTAR'
              ? canvasResult.treeNodes?.length || 0
              : canvasResult.nodesExplored || 0,
        },
      };
    }
    if (!gridResult) return null;
    return {
      algorithm: gridLastAlgo || gridAlgo,
      summary: {
        success: gridResult.success,
        path_length: gridResult.success ? Number(gridResult.pathLength.toFixed(2)) : null,
        planning_time_ms: Number(gridResult.planningTime.toFixed(2)),
        nodes: gridResult.nodesExplored,
      },
    };
  }, [canvasAlgo, canvasLastAlgo, canvasResult, gridAlgo, gridLastAlgo, gridResult, workspace]);

  // Active telemetry values
  const activeAlgoLabel =
    workspace === 'canvas'
      ? canvasLastAlgo
        ? algoDisplayName(canvasLastAlgo)
        : algoDisplayName(canvasAlgo)
      : gridLastAlgo
      ? algoDisplayName(gridLastAlgo)
      : algoDisplayName(gridAlgo);

  const activeResult = workspace === 'canvas' ? canvasResult : gridResult;
  const activeSuccess = activeResult ? (activeResult.success ? 'Yes' : 'No') : '—';
  const activeLength = activeResult?.success
    ? (workspace === 'canvas' ? pathLength(activeResult.path) : activeResult.pathLength).toFixed(1)
    : '—';
  const activeTime = activeResult ? `${activeResult.planningTime.toFixed(1)} ms` : '—';

  const isSamplingAlgo = canvasAlgo === 'RRT' || canvasAlgo === 'RRTSTAR';

  return (
    <div className="app-shell">
      {/* TOP BAR WITH UNMISTAKABLE WORKSPACE TABS */}
      <header className="app-header">
        <div className="brand">
          <div className="brand-mark">
            PATHFINDER <span>PRO</span>
          </div>
          <div className="brand-sub">Autonomous Navigation &amp; Grid Studio</div>
        </div>

        <div className="workspace-tabs" role="tablist" aria-label="Workspace mode">
          <button
            type="button"
            role="tab"
            aria-selected={workspace === 'canvas'}
            className={`workspace-tab ${workspace === 'canvas' ? 'active' : ''}`}
            onClick={() => {
              cancelAnimations();
              setWorkspace('canvas');
              setCompareData(null);
              setStatusMsg(null);
              setHoverCoord({ label: 'x: —  y: —' });
            }}
          >
            <span className="tab-icon">◎</span>
            2D Robotics Canvas
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspace === 'grid'}
            className={`workspace-tab ${workspace === 'grid' ? 'active' : ''}`}
            onClick={() => {
              cancelAnimations();
              setWorkspace('grid');
              setCompareData(null);
              setStatusMsg(null);
              setHoverCoord({ label: 'row: —  col: —' });
            }}
          >
            <span className="tab-icon">▦</span>
            Grid Studio
          </button>
        </div>

        <div className="header-right">
          <button
            type="button"
            className={`quick-pill ${quickMode ? 'active' : ''}`}
            onClick={() => setQuickMode((q) => !q)}
            title="Toggle instant sub-millisecond solving & live drag re-planning"
          >
            ⚡ Quick Mode: {quickMode ? 'ON' : 'OFF'}
          </button>
          <div className="coord-readout">{hoverCoord.label}</div>
          <div className="ai-status">
            <span className={`ai-dot ${aiMode === 'live' ? 'live' : 'local'}`} />
            <span>{aiMode === 'thinking' ? 'thinking…' : aiMode === 'live' ? 'Claude live' : 'AI ready'}</span>
          </div>
          <button type="button" className="about-btn" onClick={() => setAboutOpen(true)}>
            ⓘ About
          </button>
        </div>
      </header>

      {/* 3-COLUMN STUDIO LAYOUT */}
      <main className="studio-main">
        {/* LEFT SIDEBAR: NUMBERED CLEAR TABS & CONTROLS */}
        <aside className="left-sidebar">
          {/* 1. ALGORITHM TABS */}
          <div className="control-card">
            <div className="card-header">
              <h2 className="card-title">Algorithm</h2>
              <span className="step-badge">STEP 1</span>
            </div>
            <div className="algo-tabs-grid">
              {(workspace === 'canvas' ? CANVAS_ALGOS : GRID_ALGOS).map((algo) => {
                const active = workspace === 'canvas' ? canvasAlgo === algo : gridAlgo === algo;
                return (
                  <button
                    key={algo}
                    type="button"
                    className={`algo-tab ${active ? 'active' : ''}`}
                    onClick={() => {
                      if (workspace === 'canvas') {
                        setCanvasAlgo(algo);
                        if (quickMode) runCanvasPlanner(algo, env, true);
                      } else {
                        setGridAlgo(algo);
                        if (quickMode) runGridPlanner(algo, grid, gridStart, gridEnd, true);
                      }
                    }}
                  >
                    <span className="algo-tab-name">{algoDisplayName(algo)}</span>
                    <span className="algo-tab-tag">{ALGO_TAGLINE[algo]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. MAP INTERACTION TOOLS */}
          <div className="control-card">
            <div className="card-header">
              <h2 className="card-title">Map Tools</h2>
              <span className="step-badge">STEP 2</span>
            </div>
            {workspace === 'canvas' ? (
              <>
                <div className="mode-grid">
                  {[
                    { id: 'start', label: 'Set start', color: '#10b981' },
                    { id: 'goal', label: 'Set goal', color: '#f59e0b' },
                    { id: 'circle', label: '+ Circle', color: '#38bdf8' },
                    { id: 'rect', label: '+ Rect', color: '#38bdf8' },
                    { id: 'erase', label: 'Erase obstacle', color: '#f43f5e', span: true },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`mode-btn ${canvasClickMode === m.id ? 'active' : ''}`}
                      style={m.span ? { gridColumn: 'span 2' } : undefined}
                      onClick={() => setCanvasClickMode(m.id)}
                    >
                      <span className="swatch" style={{ background: m.color }} />
                      {m.label}
                    </button>
                  ))}
                </div>
                {(canvasClickMode === 'circle' || canvasClickMode === 'rect') && (
                  <label className="field" style={{ marginTop: 12 }}>
                    <span className="field-label">
                      Obstacle size <b>{obstacleSize}</b>
                    </span>
                    <input
                      type="range"
                      min="6"
                      max="50"
                      value={obstacleSize}
                      onChange={(e) => setObstacleSize(Number(e.target.value))}
                    />
                  </label>
                )}
              </>
            ) : (
              <div className="mode-grid">
                {[
                  { id: 'wall', label: 'Draw wall', color: '#64748b' },
                  { id: 'erase', label: 'Erase wall', color: '#f43f5e' },
                  { id: 'start', label: 'Set start', color: '#10b981' },
                  { id: 'end', label: 'Set goal', color: '#f43f5e' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`mode-btn ${gridClickMode === m.id ? 'active' : ''}`}
                    onClick={() => setGridClickMode(m.id)}
                  >
                    <span className="swatch" style={{ background: m.color }} />
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3. MAP PRESETS */}
          <div className="control-card">
            <div className="card-header">
              <h2 className="card-title">Map Presets</h2>
              <span className="step-badge">STEP 3</span>
            </div>
            {workspace === 'canvas' ? (
              <>
                <div className="btn-row" style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      cancelAnimations();
                      const next = env.clone();
                      next.addRandomObstacles(5);
                      setEnv(next);
                      setCanvasResult(null);
                      setRobotPos(null);
                      setCompareData(null);
                    }}
                  >
                    Random ×5
                  </button>
                  <button
                    type="button"
                    className="btn danger"
                    onClick={() => {
                      cancelAnimations();
                      const next = env.clone();
                      next.clearObstacles();
                      setEnv(next);
                      setCanvasResult(null);
                      setRobotPos(null);
                      setCompareData(null);
                      setStatusMsg(null);
                    }}
                  >
                    Clear map
                  </button>
                </div>
                <div className="btn-row" style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      cancelAnimations();
                      const next = buildDemoEnvironment();
                      setEnv(next);
                      setCompareData(null);
                      if (quickMode) runCanvasPlanner(canvasAlgo, next, true);
                      else {
                        setCanvasResult(null);
                        setRobotPos(null);
                      }
                    }}
                  >
                    Demo map
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      cancelAnimations();
                      const next = buildCorridorEnvironment();
                      setEnv(next);
                      setCompareData(null);
                      if (quickMode) runCanvasPlanner(canvasAlgo, next, true);
                      else {
                        setCanvasResult(null);
                        setRobotPos(null);
                      }
                    }}
                  >
                    Corridor
                  </button>
                </div>
                <button
                  type="button"
                  className="btn ghost block"
                  onClick={() => {
                    cancelAnimations();
                    const next = buildNarrowGapEnvironment();
                    setEnv(next);
                    setCompareData(null);
                    if (quickMode) runCanvasPlanner(canvasAlgo, next, true);
                    else {
                      setCanvasResult(null);
                      setRobotPos(null);
                    }
                  }}
                >
                  Narrow Gap Challenge
                </button>
              </>
            ) : (
              <>
                <div className="btn-row" style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      cancelAnimations();
                      const next = generateMazeGrid(
                        DEFAULT_GRID_ROWS,
                        DEFAULT_GRID_COLS,
                        gridStart,
                        gridEnd
                      );
                      setGrid(next);
                      setCompareData(null);
                      if (quickMode) runGridPlanner(gridAlgo, next, gridStart, gridEnd, true);
                      else {
                        setGridVisitedSet(new Set());
                        setGridPathSet(new Set());
                        setGridResult(null);
                      }
                    }}
                  >
                    Maze
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      cancelAnimations();
                      const next = generateRandomGridMap(
                        DEFAULT_GRID_ROWS,
                        DEFAULT_GRID_COLS,
                        0.26,
                        gridStart,
                        gridEnd
                      );
                      setGrid(next);
                      setCompareData(null);
                      if (quickMode) runGridPlanner(gridAlgo, next, gridStart, gridEnd, true);
                      else {
                        setGridVisitedSet(new Set());
                        setGridPathSet(new Set());
                        setGridResult(null);
                      }
                    }}
                  >
                    Random
                  </button>
                </div>
                <button
                  type="button"
                  className="btn danger block"
                  onClick={() => {
                    cancelAnimations();
                    setGrid(createGrid(DEFAULT_GRID_ROWS, DEFAULT_GRID_COLS));
                    setGridVisitedSet(new Set());
                    setGridPathSet(new Set());
                    setGridResult(null);
                    setCompareData(null);
                    setStatusMsg(null);
                  }}
                >
                  Clear grid
                </button>
              </>
            )}
          </div>

          {/* 4. PARAMETERS & COORDINATES */}
          <div className="control-card">
            <div className="card-header">
              <h2 className="card-title">Parameters</h2>
              <span className="step-badge">TUNING</span>
            </div>
            {workspace === 'canvas' ? (
              <>
                <div className="coord-pair">
                  <label className="field">
                    <span className="field-label">Start X</span>
                    <input
                      type="number"
                      min="0"
                      max="200"
                      value={env.start[0]}
                      onChange={(e) => {
                        const next = env.clone();
                        next.start[0] = Number(e.target.value);
                        setEnv(next);
                      }}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Start Y</span>
                    <input
                      type="number"
                      min="0"
                      max="200"
                      value={env.start[1]}
                      onChange={(e) => {
                        const next = env.clone();
                        next.start[1] = Number(e.target.value);
                        setEnv(next);
                      }}
                    />
                  </label>
                </div>
                <div className="coord-pair">
                  <label className="field">
                    <span className="field-label">Goal X</span>
                    <input
                      type="number"
                      min="0"
                      max="200"
                      value={env.goal[0]}
                      onChange={(e) => {
                        const next = env.clone();
                        next.goal[0] = Number(e.target.value);
                        setEnv(next);
                      }}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Goal Y</span>
                    <input
                      type="number"
                      min="0"
                      max="200"
                      value={env.goal[1]}
                      onChange={(e) => {
                        const next = env.clone();
                        next.goal[1] = Number(e.target.value);
                        setEnv(next);
                      }}
                    />
                  </label>
                </div>

                {isSamplingAlgo ? (
                  <>
                    <div className="coord-pair">
                      <label className="field">
                        <span className="field-label">Step size</span>
                        <input
                          type="number"
                          min="1"
                          max="50"
                          step="0.5"
                          value={canvasParams.stepSize}
                          onChange={(e) =>
                            setCanvasParams((p) => ({ ...p, stepSize: Number(e.target.value) }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Iterations</span>
                        <input
                          type="number"
                          min="100"
                          max="50000"
                          step="100"
                          value={
                            canvasAlgo === 'RRTSTAR'
                              ? canvasParams.starIterations
                              : canvasParams.maxIterations
                          }
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setCanvasParams((p) =>
                              canvasAlgo === 'RRTSTAR'
                                ? { ...p, starIterations: val }
                                : { ...p, maxIterations: val }
                            );
                          }}
                        />
                      </label>
                    </div>
                    <div className="coord-pair">
                      <label className="field">
                        <span className="field-label">Goal thresh</span>
                        <input
                          type="number"
                          min="1"
                          max="50"
                          value={canvasParams.goalThreshold}
                          onChange={(e) =>
                            setCanvasParams((p) => ({ ...p, goalThreshold: Number(e.target.value) }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Robot radius</span>
                        <input
                          type="number"
                          min="0"
                          max="20"
                          value={canvasParams.robotRadius}
                          onChange={(e) =>
                            setCanvasParams((p) => ({ ...p, robotRadius: Number(e.target.value) }))
                          }
                        />
                      </label>
                    </div>
                    {canvasAlgo === 'RRTSTAR' && (
                      <label className="field">
                        <span className="field-label">Rewire radius</span>
                        <input
                          type="number"
                          min="5"
                          max="100"
                          value={canvasParams.rewireRadius}
                          onChange={(e) =>
                            setCanvasParams((p) => ({ ...p, rewireRadius: Number(e.target.value) }))
                          }
                        />
                      </label>
                    )}
                  </>
                ) : (
                  <>
                    <div className="coord-pair">
                      <label className="field">
                        <span className="field-label">Grid res</span>
                        <input
                          type="number"
                          min="2"
                          max="20"
                          value={canvasParams.resolution}
                          onChange={(e) =>
                            setCanvasParams((p) => ({ ...p, resolution: Number(e.target.value) }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Robot radius</span>
                        <input
                          type="number"
                          min="0"
                          max="20"
                          value={canvasParams.robotRadius}
                          onChange={(e) =>
                            setCanvasParams((p) => ({ ...p, robotRadius: Number(e.target.value) }))
                          }
                        />
                      </label>
                    </div>
                    {(canvasAlgo === 'ASTAR' || canvasAlgo === 'GREEDY') && (
                      <label className="field">
                        <span className="field-label">Heuristic</span>
                        <select
                          value={canvasParams.heuristicKind}
                          onChange={(e) =>
                            setCanvasParams((p) => ({ ...p, heuristicKind: e.target.value }))
                          }
                        >
                          <option value="euclidean">Euclidean</option>
                          <option value="manhattan">Manhattan</option>
                          <option value="chebyshev">Chebyshev</option>
                        </select>
                      </label>
                    )}
                    <label className="toggle-row">
                      <span>8-way diagonal moves</span>
                      <input
                        type="checkbox"
                        checked={canvasParams.allowDiagonal}
                        onChange={(e) =>
                          setCanvasParams((p) => ({ ...p, allowDiagonal: e.target.checked }))
                        }
                      />
                    </label>
                  </>
                )}
              </>
            ) : (
              <>
                {(gridAlgo === 'ASTAR' || gridAlgo === 'GREEDY') && (
                  <label className="field">
                    <span className="field-label">Heuristic</span>
                    <select
                      value={gridHeuristic}
                      onChange={(e) => setGridHeuristic(e.target.value)}
                    >
                      <option value="euclidean">Euclidean</option>
                      <option value="manhattan">Manhattan</option>
                      <option value="chebyshev">Chebyshev</option>
                    </select>
                  </label>
                )}
                <label className="toggle-row">
                  <span>8-way diagonal moves</span>
                  <input
                    type="checkbox"
                    checked={gridDiagonal}
                    onChange={(e) => setGridDiagonal(e.target.checked)}
                  />
                </label>
                {!quickMode && (
                  <label className="field" style={{ marginTop: 10 }}>
                    <span className="field-label">
                      Animation speed <b>{gridSpeed}%</b>
                    </span>
                    <input
                      type="range"
                      min="10"
                      max="100"
                      value={gridSpeed}
                      onChange={(e) => setGridSpeed(Number(e.target.value))}
                    />
                  </label>
                )}
              </>
            )}
          </div>
        </aside>

        {/* CENTER STAGE: ACTION BAR + VIEWPORT + TELEMETRY + BENCHMARK */}
        <section className="stage-col">
          <div className="stage-action-bar">
            <div className="action-bar-left">
              <button
                type="button"
                className="btn primary"
                onClick={() => (workspace === 'canvas' ? runCanvasPlanner() : runGridPlanner())}
              >
                {quickMode ? '⚡ Quick Solve' : '▶ Run & Animate'}
              </button>

              {workspace === 'canvas' && (
                <button type="button" className="btn amber" onClick={handleSmoothPath}>
                  〰 Smooth Path
                </button>
              )}
            </div>

            <button type="button" className="btn" onClick={runComparison}>
              Compare All Algorithms on Current Map
            </button>
          </div>

          {workspace === 'canvas' ? (
            <CanvasWorkspace
              env={env}
              result={canvasResult}
              algorithm={canvasLastAlgo || canvasAlgo}
              robotPos={robotPos}
              clickMode={canvasClickMode}
              obstacleSize={obstacleSize}
              quickMode={quickMode}
              onHoverCoord={setHoverCoord}
              onCanvasAction={handleCanvasAction}
              onDragPoint={handleCanvasDragPoint}
            />
          ) : (
            <GridWorkspace
              grid={grid}
              start={gridStart}
              end={gridEnd}
              visitedSet={gridVisitedSet}
              pathSet={gridPathSet}
              clickMode={gridClickMode}
              quickMode={quickMode}
              onCellInteract={handleGridCellInteract}
              onDragEndpoint={handleGridDragEndpoint}
              onHoverCoord={setHoverCoord}
            />
          )}

          <div className="metrics">
            <div className="metric">
              <div className="k">Algorithm</div>
              <div className="v">{activeAlgoLabel}</div>
            </div>
            <div className="metric">
              <div className="k">Success</div>
              <div
                className={`v ${
                  activeResult ? (activeResult.success ? 'ok' : 'bad') : ''
                }`}
              >
                {activeSuccess}
              </div>
            </div>
            <div className="metric">
              <div className="k">Path length</div>
              <div className="v">{activeLength}</div>
            </div>
            <div className="metric">
              <div className="k">Plan time</div>
              <div className="v">{activeTime}</div>
            </div>
          </div>

          {statusMsg && <div className={`status-msg ${statusMsg.kind}`}>{statusMsg.text}</div>}

          {compareData && (
            <>
              <table className="compare-table">
                <thead>
                  <tr>
                    <th>Metric</th>
                    {compareData.columns.map((c) => (
                      <th key={c}>{algoDisplayName(c)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Path length</td>
                    {compareData.columns.map((c) => {
                      const r = compareData.results[c];
                      return (
                        <td key={c}>
                          {r && r.success && r.pathLength !== null ? r.pathLength.toFixed(1) : 'N/A'}
                        </td>
                      );
                    })}
                  </tr>
                  <tr>
                    <td>Planning time</td>
                    {compareData.columns.map((c) => {
                      const r = compareData.results[c];
                      return <td key={c}>{r ? `${r.time.toFixed(2)} ms` : '—'}</td>;
                    })}
                  </tr>
                  <tr>
                    <td>Nodes explored</td>
                    {compareData.columns.map((c) => {
                      const r = compareData.results[c];
                      return <td key={c}>{r ? r.nodes : '—'}</td>;
                    })}
                  </tr>
                  <tr>
                    <td>Success</td>
                    {compareData.columns.map((c) => {
                      const r = compareData.results[c];
                      return <td key={c}>{r ? (r.success ? 'Yes' : 'No') : '—'}</td>;
                    })}
                  </tr>
                </tbody>
              </table>
              <div className="compare-explain">{compareData.explanation}</div>
            </>
          )}
        </section>

        {/* RIGHT SIDEBAR: AI ASSISTANT */}
        <AiAssistant
          envWidth={env.width}
          envHeight={env.height}
          aiMode={aiMode}
          onAiModeChange={setAiMode}
          onExecuteCommand={handleAiCommand}
          onExplainRequest={handleAiExplainRequest}
        />
      </main>

      <AboutModal open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  );
}
