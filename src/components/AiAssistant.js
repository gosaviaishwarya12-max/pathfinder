import React, { useEffect, useRef, useState } from 'react';
import { algoDisplayName, localParseCommand, safeJsonParse } from '../engine/assistant';

const COMMAND_SYSTEM_PROMPT = `You are the command interpreter for a unified robot & grid path-planning studio.
Convert the user's natural-language instruction into a SINGLE JSON object and output ONLY that JSON object — no markdown fences, no commentary.

Schema:
{
  "algorithm": "RRT" | "RRTSTAR" | "ASTAR" | "DIJKSTRA" | "BFS" | "DFS" | "GREEDY" | null,
  "workspace": "canvas" | "grid" | null,
  "start": [x, y] | null,
  "goal": [x, y] | null,
  "quickMode": boolean | null,
  "action": "plan" | "add_random_obstacles" | "clear_obstacles" | "generate_maze" | "demo_map" | "smooth_path" | "explain" | "compare" | null,
  "num_obstacles": integer | null,
  "reply": "short natural-language acknowledgement"
}`;

export default function AiAssistant({
  envWidth,
  envHeight,
  aiMode,
  onAiModeChange,
  onExecuteCommand,
  onExplainRequest,
}) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef(null);

  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [messages]);

  function getApiKey() {
    if (typeof window !== 'undefined' && window.__ANTHROPIC_API_KEY__) {
      return window.__ANTHROPIC_API_KEY__;
    }
    return process.env.REACT_APP_ANTHROPIC_API_KEY || null;
  }

  async function tryClaudeCommand(userText) {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error('No API key configured');
    const prompt = `WIDTH=${envWidth}, HEIGHT=${envHeight}\nUser instruction: "${userText}"\nReturn only the JSON object.`;
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 400,
        system: COMMAND_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!response.ok) throw new Error('API unavailable');
    const data = await response.json();
    const text = (data.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n');
    const raw = safeJsonParse(text);
    return {
      algorithm: raw.algorithm || null,
      workspace: raw.workspace || null,
      start: raw.start || null,
      goal: raw.goal || null,
      quickMode: typeof raw.quickMode === 'boolean' ? raw.quickMode : null,
      action: raw.action || null,
      numObstacles: raw.num_obstacles || null,
      reply: raw.reply || 'Done.',
    };
  }

  async function tryClaudeExplain(algoLabel, summary) {
    const apiKey = getApiKey();
    if (!apiKey) throw new Error('No API key configured');
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-6',
        max_tokens: 300,
        system:
          'You are a robotics assistant explaining a path-planning result in 2-4 plain sentences. Only cite numbers given in the data.',
        messages: [
          {
            role: 'user',
            content: `Algorithm used: ${algoLabel}\nResult data: ${JSON.stringify(summary)}\nExplain this result clearly.`,
          },
        ],
      }),
    });
    if (!response.ok) throw new Error('API unavailable');
    const data = await response.json();
    return (data.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
  }

  async function submitText(textToSend) {
    const trimmed = textToSend.trim();
    if (!trimmed || busy) return;

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setInput('');
    setBusy(true);
    onAiModeChange('thinking');

    let cmd;
    let source;
    try {
      cmd = await tryClaudeCommand(trimmed);
      source = 'via Claude';
      onAiModeChange('live');
    } catch {
      cmd = localParseCommand(trimmed, envWidth, envHeight);
      source = 'via local parser';
      onAiModeChange('local');
    }

    let reply = cmd.reply || 'Done.';
    if (cmd.action === 'explain') {
      const info = onExplainRequest();
      if (!info) {
        reply = "I haven't run a planner yet — click Run Planner or try 'use A* and plan' first.";
      } else {
        try {
          reply = await tryClaudeExplain(algoDisplayName(info.algorithm), info.summary);
        } catch {
          reply = info.summary.success
            ? `${algoDisplayName(info.algorithm)} found a ${info.summary.path_length}-unit path in ${info.summary.planning_time_ms} ms, exploring ${info.summary.nodes} nodes.`
            : `${algoDisplayName(info.algorithm)} could not find a collision-free path with the current obstacles and settings.`;
        }
      }
    } else {
      const actionReply = onExecuteCommand(cmd);
      if (actionReply) reply = actionReply;
    }

    setMessages((prev) => [...prev, { role: 'assistant', text: reply, tag: source }]);
    setBusy(false);
  }

  const examples = [
    'Use RRT* and move goal to bottom right',
    'Switch to grid mode and generate a maze',
    'Use A* with quick mode',
    'Add 6 random obstacles',
    'Compare all algorithms',
    'Explain the result',
  ];

  return (
    <div className="panel chat-panel-col">
      <h2>AI Assistant</h2>
      <div className="chat-log" ref={logRef}>
        {messages.length === 0 ? (
          <div className="chat-empty">
            Tell the planner what to do in plain language.
            <br />
            Controls both 2D Robotics Canvas and Grid Studio.
            <div className="chat-examples">
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className="chat-example"
                  onClick={() => submitText(ex)}
                >
                  &ldquo;{ex}&rdquo;
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div key={idx} className={`chat-msg ${m.role}`}>
              {m.text}
              {m.tag && <span className="tag">{m.tag}</span>}
            </div>
          ))
        )}
      </div>

      <div className="chat-input-row">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submitText(input);
          }}
          placeholder="e.g. 'use RRT* and smooth path'"
          aria-label="AI Assistant command input"
        />
        <button
          type="button"
          className="btn primary"
          onClick={() => submitText(input)}
          disabled={busy}
        >
          Send
        </button>
      </div>

      <div className="chat-hint">
        Status: {aiMode === 'live' ? 'Claude live' : 'Built-in NLP command parser active'} — works offline with zero configuration.
      </div>
    </div>
  );
}
