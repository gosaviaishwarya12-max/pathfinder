import React, { useEffect, useRef } from 'react';
import { pixelToWorld, worldToPixel } from '../engine/assistant';

const CANVAS_PX = 600;

function drawStar(ctx, cx, cy, r, points, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : r / 2.3;
    const ang = (Math.PI / points) * i - Math.PI / 2;
    const x = cx + rad * Math.cos(ang);
    const y = cy + rad * Math.sin(ang);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0A1F3D';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export default function CanvasWorkspace({
  env,
  result,
  algorithm,
  robotPos,
  clickMode,
  obstacleSize,
  quickMode,
  onHoverCoord,
  onCanvasAction,
  onDragPoint,
}) {
  const canvasRef = useRef(null);
  const draggingRef = useRef(null); // 'start' | 'goal' | null

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const toPx = (wx, wy) => worldToPixel(wx, wy, CANVAS_PX, CANVAS_PX, env);

    // Background + Grid
    ctx.fillStyle = '#090D16';
    ctx.fillRect(0, 0, CANVAS_PX, CANVAS_PX);

    for (let x = 0; x <= env.width; x += 10) {
      const [px] = toPx(x, 0);
      ctx.strokeStyle = x % 50 === 0 ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.045)';
      ctx.lineWidth = x % 50 === 0 ? 1 : 0.6;
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, CANVAS_PX);
      ctx.stroke();
    }
    for (let y = 0; y <= env.height; y += 10) {
      const [, py] = toPx(0, y);
      ctx.strokeStyle = y % 50 === 0 ? 'rgba(148,163,184,0.14)' : 'rgba(148,163,184,0.045)';
      ctx.lineWidth = y % 50 === 0 ? 1 : 0.6;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(CANVAS_PX, py);
      ctx.stroke();
    }

    // Visited grid cells (for grid-based planners on the 2D canvas)
    if (result && result.visitedCells && result.visitedCells.size > 0) {
      const res = result.resolution;
      const cellPxW = (res / env.width) * CANVAS_PX;
      const cellPxH = (res / env.height) * CANVAS_PX;
      ctx.fillStyle = 'rgba(99,102,241,0.18)';
      for (const cellKey of result.visitedCells) {
        const [row, col] = cellKey.split(',').map(Number);
        const wx = col * res;
        const wyTop = (row + 1) * res;
        const [px, py] = toPx(wx, wyTop);
        ctx.fillRect(px, py, cellPxW, cellPxH);
      }
    }

    // Obstacles — dimensional beveled slate-crimson architectural blocks & pillars
    for (const obs of env.obstacles) {
      if (typeof ctx.save === 'function') ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 4;

      if (obs.type === 'rect') {
        const [px, py] = toPx(obs.x, obs.y + obs.h);
        const wPx = (obs.w / env.width) * CANVAS_PX;
        const hPx = (obs.h / env.height) * CANVAS_PX;

        let fillStyle = '#251c2b';
        if (typeof ctx.createLinearGradient === 'function') {
          const grad = ctx.createLinearGradient(px, py, px + wPx, py + hPx);
          grad.addColorStop(0, '#332438');
          grad.addColorStop(0.55, '#221928');
          grad.addColorStop(1, '#16111c');
          fillStyle = grad;
        }
        ctx.fillStyle = fillStyle;
        ctx.fillRect(px, py, wPx, hPx);

        // Reset shadow for crisp strokes and bevels
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        // Crisp outer crimson-rose rim
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.62)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(px, py, wPx, hPx);

        // Top-left specular edge highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 1, py + hPx - 1);
        ctx.lineTo(px + 1, py + 1);
        ctx.lineTo(px + wPx - 1, py + 1);
        ctx.stroke();

        // Subtle inner engineering inset frame when large enough
        if (wPx > 14 && hPx > 14) {
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.18)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px + 4, py + 4, wPx - 8, hPx - 8);
        }
      } else {
        const [px, py] = toPx(obs.x, obs.y);
        const rPx = (obs.r / env.width) * CANVAS_PX;

        let fillStyle = '#251c2b';
        if (typeof ctx.createRadialGradient === 'function') {
          const grad = ctx.createRadialGradient(
            px - rPx * 0.28,
            py - rPx * 0.28,
            rPx * 0.1,
            px,
            py,
            rPx
          );
          grad.addColorStop(0, '#3d2a42');
          grad.addColorStop(0.65, '#241a29');
          grad.addColorStop(1, '#15101a');
          fillStyle = grad;
        }
        ctx.fillStyle = fillStyle;
        ctx.beginPath();
        ctx.arc(px, py, rPx, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;

        // Crisp outer rim
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Concentric inner ring for precision pillar look
        if (rPx > 8) {
          ctx.beginPath();
          ctx.arc(px, py, rPx * 0.68, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.22)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }

      if (typeof ctx.restore === 'function') ctx.restore();
    }

    // RRT / RRT* search tree
    if (result && result.treeNodes && (algorithm === 'RRT' || algorithm === 'RRTSTAR')) {
      ctx.strokeStyle = 'rgba(129,140,248,0.34)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (const node of result.treeNodes) {
        if (node.parent) {
          const [x1, y1] = toPx(node.x, node.y);
          const [x2, y2] = toPx(node.parent.x, node.parent.y);
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
      }
      ctx.stroke();
    }

    // Final planned path
    if (result && result.success && result.path && result.path.length >= 2) {
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(56,189,248,0.6)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      result.path.forEach(([wx, wy], idx) => {
        const [px, py] = toPx(wx, wy);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Start & Goal markers
    const [sx, sy] = toPx(env.start[0], env.start[1]);
    ctx.fillStyle = '#10B981';
    ctx.beginPath();
    ctx.arc(sx, sy, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#090D16';
    ctx.lineWidth = 2;
    ctx.stroke();

    const [gx, gy] = toPx(env.goal[0], env.goal[1]);
    drawStar(ctx, gx, gy, 10, 5, '#F59E0B');

    // Animated robot
    if (robotPos) {
      const [rx, ry] = toPx(robotPos[0], robotPos[1]);
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.arc(rx, ry, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }, [env, result, algorithm, robotPos]);

  function getWorldPoint(evt) {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const px = (evt.clientX - rect.left) * (CANVAS_PX / rect.width);
    const py = (evt.clientY - rect.top) * (CANVAS_PX / rect.height);
    return pixelToWorld(px, py, CANVAS_PX, CANVAS_PX, env);
  }

  function handlePointerDown(evt) {
    const [wx, wy] = getWorldPoint(evt);
    // Allow grabbing Start or Goal directly when near them (within 9 world units) for quick drag re-plan
    if (Math.hypot(wx - env.start[0], wy - env.start[1]) <= 9) {
      draggingRef.current = 'start';
      return;
    }
    if (Math.hypot(wx - env.goal[0], wy - env.goal[1]) <= 9) {
      draggingRef.current = 'goal';
      return;
    }
    onCanvasAction(wx, wy, clickMode, obstacleSize);
  }

  function handlePointerMove(evt) {
    const [wx, wy] = getWorldPoint(evt);
    onHoverCoord({ label: `x: ${wx.toFixed(0)}  y: ${wy.toFixed(0)}` });

    if (draggingRef.current) {
      onDragPoint(draggingRef.current, [
        Math.round(wx * 10) / 10,
        Math.round(wy * 10) / 10,
      ]);
    }
  }

  function handlePointerUp() {
    draggingRef.current = null;
  }

  const modeCaptions = {
    start: 'Set start (or drag Start/Goal markers directly)',
    goal: 'Set goal (or drag Start/Goal markers directly)',
    circle: `Add circle obstacle (diameter ${obstacleSize})`,
    rect: `Add square obstacle (${obstacleSize}×${obstacleSize})`,
    erase: 'Erase obstacle',
  };

  return (
    <>
      <div className="canvas-wrap">
        <div className="canvas-frame">
          <canvas
            ref={canvasRef}
            width={CANVAS_PX}
            height={CANVAS_PX}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              draggingRef.current = null;
              onHoverCoord({ label: 'x: —  y: —' });
            }}
          />
          <div className="corner-tag tl">0,200</div>
          <div className="corner-tag br">200,0</div>
        </div>
      </div>

      <div className="mode-caption">
        Click mode: <b>{modeCaptions[clickMode]}</b>
        {quickMode ? ' • ⚡ Live drag re-planning active' : ''}
      </div>

      <div className="legend">
        <div className="legend-item">
          <span className="legend-swatch" style={{ background: '#10B981' }} />
          Start
        </div>
        <div className="legend-item">
          <span className="legend-swatch" style={{ background: '#F59E0B' }} />
          Goal
        </div>
        <div className="legend-item">
          <span className="legend-swatch" style={{ background: '#38BDF8' }} />
          Path
        </div>
        <div className="legend-item">
          <span className="legend-swatch" style={{ background: 'rgba(129,140,248,0.55)' }} />
          Tree / Visited
        </div>
        <div className="legend-item">
          <span
            className="legend-swatch"
            style={{ background: '#2b1d30', border: '1px solid rgba(244, 63, 94, 0.7)' }}
          />
          Obstacle
        </div>
      </div>
    </>
  );
}
