import React, { useEffect } from 'react';

export default function AboutModal({ open, onClose }) {
  useEffect(() => {
    if (!open) return;
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="about-title">
        <button className="modal-close" onClick={onClose} aria-label="Close modal">
          ✕
        </button>
        <h1 id="about-title">
          PATHFINDER<span>STUDIO</span>
        </h1>
        <div className="modal-sub">
          Merged 2D Robotics Planner (Pathfinder Lab) &amp; Discrete Grid Simulator (PathMind)
        </div>

        <div className="modal-stats">
          <div className="modal-stat">
            <div className="n">7</div>
            <div className="l">Algorithms</div>
          </div>
          <div className="modal-stat">
            <div className="n">2</div>
            <div className="l">Workspaces</div>
          </div>
          <div className="modal-stat">
            <div className="n">&lt;1ms</div>
            <div className="l">Quick Solve</div>
          </div>
        </div>

        <h3>Unified Capabilities</h3>
        <div className="phase-list">
          <div className="phase-item">
            <span className="phase-check">✓</span>
            <div>
              <b>2D Robotics Canvas</b> —{' '}
              <span className="desc">
                Continuous 200×200 environment with rectangle &amp; circle obstacles, robot radius clearance, RRT, RRT* rewiring, path smoothing, and real-time robot simulation.
              </span>
            </div>
          </div>
          <div className="phase-item">
            <span className="phase-check">✓</span>
            <div>
              <b>Interactive Grid Studio</b> —{' '}
              <span className="desc">
                Discrete grid with click-and-drag wall drawing, recursive-division maze generator, random maps, 4-way/8-way movement, and speed-controlled or instant exploration.
              </span>
            </div>
          </div>
          <div className="phase-item">
            <span className="phase-check">✓</span>
            <div>
              <b>Quick Mode &amp; Live Drag Re-planning</b> —{' '}
              <span className="desc">
                MinHeap-backed A*, Dijkstra, and Greedy Best-First solve in sub-millisecond time; drag Start or Goal anywhere to recompute routes live at 60fps.
              </span>
            </div>
          </div>
          <div className="phase-item">
            <span className="phase-check">✓</span>
            <div>
              <b>Side-by-Side Comparison &amp; AI Assistant</b> —{' '}
              <span className="desc">
                Benchmark all algorithms on the exact same map with automatic plain-English analysis and natural-language command control.
              </span>
            </div>
          </div>
        </div>

        <h3>Algorithms Included</h3>
        <div className="tech-grid">
          <div className="tech-chip">RRT</div>
          <div className="tech-chip">RRT*</div>
          <div className="tech-chip">A* Search</div>
          <div className="tech-chip">Dijkstra</div>
          <div className="tech-chip">BFS</div>
          <div className="tech-chip">DFS</div>
          <div className="tech-chip">Greedy</div>
          <div className="tech-chip">Path Smoother</div>
        </div>
      </div>
    </div>
  );
}
