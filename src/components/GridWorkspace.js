import React, { useRef } from 'react';

export default function GridWorkspace({
  grid,
  start,
  end,
  visitedSet,
  pathSet,
  clickMode,
  quickMode,
  onCellInteract,
  onDragEndpoint,
  onHoverCoord,
}) {
  const dragModeRef = useRef(null); // 'wall' | 'erase' | 'start' | 'end' | null

  const cols = grid[0]?.length || 34;

  function handlePointerDown(r, c) {
    if (start && r === start.row && c === start.col) {
      dragModeRef.current = 'start';
      return;
    }
    if (end && r === end.row && c === end.col) {
      dragModeRef.current = 'end';
      return;
    }
    if (clickMode === 'wall') {
      const targetWall = !grid[r][c].isWall;
      dragModeRef.current = targetWall ? 'wall' : 'erase';
      onCellInteract(r, c, targetWall ? 'wall' : 'erase');
    } else if (clickMode === 'erase') {
      dragModeRef.current = 'erase';
      onCellInteract(r, c, 'erase');
    } else {
      onCellInteract(r, c, clickMode);
    }
  }

  function handlePointerEnter(r, c) {
    onHoverCoord({ label: `row: ${r}  col: ${c}` });
    if (!dragModeRef.current) return;
    if (dragModeRef.current === 'start' || dragModeRef.current === 'end') {
      onDragEndpoint(dragModeRef.current, { row: r, col: c });
    } else {
      onCellInteract(r, c, dragModeRef.current);
    }
  }

  function clearDrag() {
    dragModeRef.current = null;
  }

  const modeCaptions = {
    start: 'Set start (or drag Start/Goal directly)',
    end: 'Set goal (or drag Start/Goal directly)',
    wall: 'Click & drag to draw/toggle walls',
    erase: 'Click & drag to erase walls',
  };

  return (
    <>
      <div
        className="grid-frame"
        onPointerUp={clearDrag}
        onPointerLeave={() => {
          clearDrag();
          onHoverCoord({ label: 'row: —  col: —' });
        }}
      >
        <div
          className="discrete-grid"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(12px, 1fr))` }}
        >
          {grid.map((row, r) =>
            row.map((cell, c) => {
              const k = `${r},${c}`;
              const isStart = start && start.row === r && start.col === c;
              const isEnd = end && end.row === r && end.col === c;
              let cls = 'grid-cell';
              if (isStart) cls += ' start';
              else if (isEnd) cls += ' end';
              else if (cell.isWall) cls += ' wall';
              else if (pathSet.has(k)) cls += ' path';
              else if (visitedSet.has(k)) cls += ' visited';

              return (
                <div
                  key={k}
                  className={cls}
                  onPointerDown={() => handlePointerDown(r, c)}
                  onPointerEnter={() => handlePointerEnter(r, c)}
                  title={`(${r}, ${c})`}
                />
              );
            })
          )}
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
          <span className="legend-swatch" style={{ background: '#F43F5E' }} />
          Goal
        </div>
        <div className="legend-item">
          <span className="legend-swatch" style={{ background: '#F59E0B' }} />
          Path
        </div>
        <div className="legend-item">
          <span className="legend-swatch" style={{ background: 'rgba(56, 189, 248, 0.45)' }} />
          Visited
        </div>
        <div className="legend-item">
          <span className="legend-swatch" style={{ background: '#26334D' }} />
          Wall
        </div>
      </div>
    </>
  );
}
