export function pixelToWorld(px, py, widthPx, heightPx, env) {
  const worldX = (px / widthPx) * env.width;
  const worldY = env.height - (py / heightPx) * env.height;
  return [
    Math.min(Math.max(worldX, 0), env.width),
    Math.min(Math.max(worldY, 0), env.height),
  ];
}

export function worldToPixel(wx, wy, widthPx, heightPx, env) {
  return [
    (wx / env.width) * widthPx,
    (1 - wy / env.height) * heightPx,
  ];
}

export function safeJsonParse(text) {
  let t = text.trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```json/i, '').replace(/^```/, '').replace(/```$/, '').trim();
  }
  try {
    return JSON.parse(t);
  } catch (e) {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(t.slice(start, end + 1));
    }
    throw e;
  }
}

export function localParseCommand(text, envWidth = 200, envHeight = 200) {
  const lower = text.toLowerCase();
  const cmd = {
    algorithm: null,
    workspace: null,
    start: null,
    goal: null,
    action: null,
    numObstacles: null,
    quickMode: null,
    reply: null,
  };

  if (/rrt\s*\*|rrt[\s-]*star\b/.test(lower)) cmd.algorithm = 'RRTSTAR';
  else if (/a\s*\*|a[\s-]*star\b|astar/.test(lower)) cmd.algorithm = 'ASTAR';
  else if (/\brrt\b/.test(lower)) cmd.algorithm = 'RRT';
  else if (/\bdijkstra\b/.test(lower)) cmd.algorithm = 'DIJKSTRA';
  else if (/\bbfs\b|breadth/.test(lower)) cmd.algorithm = 'BFS';
  else if (/\bdfs\b|depth/.test(lower)) cmd.algorithm = 'DFS';
  else if (/\bgreedy\b|best[\s-]*first/.test(lower)) cmd.algorithm = 'GREEDY';

  if (/grid\s*(mode|studio|view)?/.test(lower)) cmd.workspace = 'grid';
  else if (/canvas|2d|robotics|continuous/.test(lower)) cmd.workspace = 'canvas';

  if (/instant|quick|fast|turbo/.test(lower)) cmd.quickMode = true;
  else if (/animate|slow|watch|step/.test(lower)) cmd.quickMode = false;

  const corner = (fracX, fracY) => [
    Math.round(envWidth * fracX),
    Math.round(envHeight * fracY),
  ];
  const positions = {
    'top left': corner(0.1, 0.9),
    'top-left': corner(0.1, 0.9),
    'top right': corner(0.9, 0.9),
    'top-right': corner(0.9, 0.9),
    'bottom left': corner(0.1, 0.1),
    'bottom-left': corner(0.1, 0.1),
    'bottom right': corner(0.9, 0.1),
    'bottom-right': corner(0.9, 0.1),
    center: corner(0.5, 0.5),
    middle: corner(0.5, 0.5),
  };

  for (const [phrase, coords] of Object.entries(positions)) {
    if (lower.includes(phrase)) {
      if (/goal|end|destination/.test(lower)) cmd.goal = coords;
      else if (/start|begin|from/.test(lower)) cmd.start = coords;
      else cmd.goal = coords;
    }
  }

  const coordMatch = lower.match(/\(?\s*(\d+)\s*,\s*(\d+)\s*\)?/);
  if (coordMatch) {
    const pt = [parseInt(coordMatch[1], 10), parseInt(coordMatch[2], 10)];
    if (/goal|end|destination/.test(lower)) cmd.goal = pt;
    else if (/start|begin/.test(lower)) cmd.start = pt;
    else if (!cmd.goal) cmd.goal = pt;
  }

  const obsMatch = lower.match(/(\d+)\s*(random\s*)?obstacles?/);
  if (obsMatch) {
    cmd.action = 'add_random_obstacles';
    cmd.numObstacles = parseInt(obsMatch[1], 10);
  } else if (/random\s*(obstacles?|map|walls?)/.test(lower)) {
    cmd.action = 'add_random_obstacles';
    cmd.numObstacles = 5;
  }

  if (/maze/.test(lower)) cmd.action = 'generate_maze';
  if (/demo/.test(lower)) cmd.action = 'demo_map';
  if (/clear (the )?(map|obstacles|walls)/.test(lower)) cmd.action = 'clear_obstacles';
  if (/explain/.test(lower)) cmd.action = 'explain';
  if (/compare/.test(lower)) cmd.action = 'compare';
  if (/shorter|smooth/.test(lower)) cmd.action = 'smooth_path';
  if (!cmd.action && (cmd.algorithm || cmd.start || cmd.goal || cmd.quickMode !== null)) {
    cmd.action = 'plan';
  }

  const parts = [];
  if (cmd.workspace) parts.push(`switching to ${cmd.workspace === 'grid' ? 'Grid Studio' : '2D Robotics Canvas'}`);
  if (cmd.algorithm) parts.push(`using ${algoDisplayName(cmd.algorithm)}`);
  if (cmd.quickMode === true) parts.push('enabling quick instant mode');
  if (cmd.start) parts.push(`start at (${cmd.start[0]}, ${cmd.start[1]})`);
  if (cmd.goal) parts.push(`goal at (${cmd.goal[0]}, ${cmd.goal[1]})`);
  if (cmd.action === 'add_random_obstacles') parts.push(`adding ${cmd.numObstacles} obstacles`);
  if (cmd.action === 'generate_maze') parts.push('generating a maze');
  if (cmd.action === 'clear_obstacles') parts.push('clearing obstacles');
  if (cmd.action === 'demo_map') parts.push('loading demo map');
  if (cmd.action === 'smooth_path') parts.push('smoothing the path');

  cmd.reply = parts.length
    ? `Got it — ${parts.join(', ')}.`
    : "I didn't catch a clear planning command — try naming an algorithm (RRT, RRT*, A*, Dijkstra, BFS, DFS, Greedy) or an action (compare, explain, maze, smooth, add obstacles).";

  return cmd;
}

export function algoDisplayName(algo) {
  const names = {
    RRT: 'RRT',
    RRTSTAR: 'RRT*',
    ASTAR: 'A*',
    DIJKSTRA: 'Dijkstra',
    BFS: 'BFS',
    DFS: 'DFS',
    GREEDY: 'Greedy',
  };
  return names[algo] || algo;
}

export function explainComparison(results) {
  const entries = Object.entries(results).filter(([, r]) => r && r.success);
  if (entries.length < 2) {
    return 'Not enough successful plans to compare yet — run a comparison with at least two valid algorithms.';
  }
  const byLen = [...entries].sort((a, b) => a[1].pathLength - b[1].pathLength);
  const byTime = [...entries].sort((a, b) => a[1].time - b[1].time);
  const [bestLenName, bestLen] = byLen[0];
  const [worstLenName, worstLen] = byLen[byLen.length - 1];
  const [fastestName, fastest] = byTime[0];

  if (entries.length === 2) {
    return `${algoDisplayName(bestLenName)} found a shorter path (${bestLen.pathLength.toFixed(1)} vs ${worstLen.pathLength.toFixed(1)} units) than ${algoDisplayName(worstLenName)}, while ${algoDisplayName(fastestName)} finished fastest (${fastest.time.toFixed(2)} ms).`;
  }

  return `${algoDisplayName(bestLenName)} found the shortest path (${bestLen.pathLength.toFixed(1)} units), while ${algoDisplayName(fastestName)} computed fastest (${fastest.time.toFixed(2)} ms). Longest path was ${algoDisplayName(worstLenName)} (${worstLen.pathLength.toFixed(1)} units). Grid searches (A*, Dijkstra, BFS) are deterministic; RRT explores rapidly via random sampling and RRT* rewires for shorter routes.`;
}
