import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import {
  buildDemoEnvironment,
  CircleObstacle,
  Environment,
  pathLength,
  RectObstacle,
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
  generateMazeGrid,
  runGridAlgorithm,
} from './engine/gridPlanners';
import { explainComparison, localParseCommand } from './engine/assistant';

describe('Environment & Geometry', () => {
  test('RectObstacle and CircleObstacle collision detection', () => {
    const rect = new RectObstacle(50, 50, 20, 20);
    expect(rect.containsPoint(60, 60)).toBe(true);
    expect(rect.containsPoint(48, 60, 5)).toBe(true);
    expect(rect.intersectsSegment([0, 60], [100, 60])).toBe(true);
    expect(rect.intersectsSegment([0, 10], [100, 10])).toBe(false);

    const circle = new CircleObstacle(100, 100, 15);
    expect(circle.containsPoint(105, 105)).toBe(true);
    expect(circle.intersectsSegment([80, 100], [120, 100])).toBe(true);
    expect(circle.intersectsSegment([0, 10], [200, 10])).toBe(false);
  });

  test('Environment rasterizes obstacles into grid', () => {
    const env = new Environment(100, 100, [10, 10], [90, 90]);
    env.addRect(40, 40, 20, 20);
    const { grid, cols, rows } = env.toGrid(10, 0);
    expect(cols).toBe(10);
    expect(rows).toBe(10);
    expect(grid[4][4]).toBe(1);
    expect(grid[0][0]).toBe(0);
  });
});

describe('2D Continuous & Rasterized Planners', () => {
  test('RRT, RRT*, and SmoothPath find valid collision-free routes', () => {
    const env = buildDemoEnvironment();
    const rrt = rrtPlan(env, { seed: 42, maxIterations: 4000, robotRadius: 4 });
    expect(rrt.success).toBe(true);
    expect(rrt.path.length).toBeGreaterThanOrEqual(2);

    const star = rrtStarPlan(env, { seed: 42, maxIterations: 1500, robotRadius: 4 });
    expect(star.success).toBe(true);
    expect(pathLength(star.path)).toBeGreaterThan(0);

    const smoothed = smoothPath(env, rrt.path, 4);
    expect(smoothed.length).toBeLessThanOrEqual(rrt.path.length);
  });

  test('A*, Dijkstra, BFS, DFS, Greedy solve demo environment without corner clipping', () => {
    const env = buildDemoEnvironment();
    for (const fn of [astarPlan, dijkstraPlan, bfsPlan, dfsPlan, greedyPlan]) {
      const res = fn(env, { resolution: 5, robotRadius: 5 });
      expect(res.success).toBe(true);
      expect(res.path.length).toBeGreaterThan(2);
    }

    // Corner-clipping check: two diagonal walls touching at corner
    const trap = new Environment(30, 30, [5, 5], [25, 25]);
    trap.addRect(10, 20, 10, 10);
    trap.addRect(20, 10, 10, 10);
    trap.addRect(0, 20, 10, 10);
    trap.addRect(20, 0, 10, 10);
    const res = astarPlan(trap, { resolution: 10, robotRadius: 0 });
    expect(res.success).toBe(false);
  });
});

describe('Grid Studio Planners & Maze', () => {
  test('Grid algorithms find shortest paths and respect unreachable walls', () => {
    const grid = createGrid(10, 12);
    const start = { row: 1, col: 1 };
    const end = { row: 8, col: 10 };

    for (const algo of ['ASTAR', 'DIJKSTRA', 'BFS', 'DFS', 'GREEDY']) {
      const res = runGridAlgorithm(grid, start, end, algo);
      expect(res.success).toBe(true);
      expect(res.path[0]).toEqual(start);
      expect(res.path[res.path.length - 1]).toEqual(end);
    }

    // Wall off column 5 completely
    for (let r = 0; r < 10; r++) grid[r][5].isWall = true;
    const blocked = runGridAlgorithm(grid, start, end, 'ASTAR');
    expect(blocked.success).toBe(false);
  });

  test('Maze generator builds a solvable maze', () => {
    const start = { row: 1, col: 1 };
    const end = { row: 13, col: 19 };
    const maze = generateMazeGrid(15, 21, start, end);
    const res = runGridAlgorithm(maze, start, end, 'BFS');
    expect(res.success).toBe(true);
  });
});

describe('AI Assistant Parser & Comparison', () => {
  test('localParseCommand handles canvas, grid, algorithms, and actions', () => {
    const c1 = localParseCommand('Use RRT* and move goal to bottom right', 200, 200);
    expect(c1.algorithm).toBe('RRTSTAR');
    expect(c1.goal).toEqual([180, 20]);

    const c2 = localParseCommand('Switch to grid mode and generate a maze', 200, 200);
    expect(c2.workspace).toBe('grid');
    expect(c2.action).toBe('generate_maze');

    const c3 = localParseCommand('Compare all algorithms', 200, 200);
    expect(c3.action).toBe('compare');
  });

  test('explainComparison summarizes multi-algorithm benchmarks', () => {
    const summary = explainComparison({
      RRT: { success: true, pathLength: 280, time: 5.1 },
      ASTAR: { success: true, pathLength: 245, time: 2.3 },
      RRTSTAR: { success: true, pathLength: 248, time: 18.4 },
    });
    expect(summary).toContain('A*');
    expect(summary).toContain('245.0');
  });
});

describe('Pathfinder Studio UI', () => {
  beforeEach(() => {
    // Mock canvas 2D context for jsdom
    HTMLCanvasElement.prototype.getContext = () => ({
      fillRect: jest.fn(),
      strokeRect: jest.fn(),
      beginPath: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      stroke: jest.fn(),
      fill: jest.fn(),
      arc: jest.fn(),
      closePath: jest.fn(),
      save: jest.fn(),
      restore: jest.fn(),
      createLinearGradient: jest.fn(() => ({ addColorStop: jest.fn() })),
      createRadialGradient: jest.fn(() => ({ addColorStop: jest.fn() })),
      createPattern: jest.fn(() => '#132C4E'),
    });
  });

  test('renders unified header, executes quick solve, switches to Grid Studio, and compares', async () => {
    render(<App />);
    expect(screen.getByText(/PATHFINDER/i)).toBeInTheDocument();

    // Quick solve on 2D Canvas
    fireEvent.click(screen.getByRole('button', { name: /Quick Solve/i }));
    expect(screen.getByText('Yes')).toBeInTheDocument();

    // Compare algorithms
    fireEvent.click(screen.getByRole('button', { name: /Compare All Algorithms on Current Map/i }));
    expect(screen.getByText(/Nodes explored/i)).toBeInTheDocument();

    // Switch to Grid Studio
    fireEvent.click(screen.getByRole('tab', { name: /Grid Studio/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Maze$/i }));
    expect(screen.getByText(/Click & drag to draw\/toggle walls/i)).toBeInTheDocument();

    // AI assistant command execution
    const input = screen.getByLabelText(/AI Assistant command input/i);
    fireEvent.change(input, { target: { value: 'Use BFS with quick mode' } });
    fireEvent.click(screen.getByRole('button', { name: /^Send$/i }));
    expect(await screen.findByText(/using BFS/i)).toBeInTheDocument();

    // About modal opens and closes
    fireEvent.click(screen.getByRole('button', { name: /About/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close modal/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }, 15000);
});
