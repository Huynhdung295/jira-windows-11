import { ExternalLink, Network } from "lucide-react";
import { useEffect, useState } from "react";
import type { TicketGraphResult } from "../../shared/types.ts";
import { jiraApi } from "../lib/api.ts";

interface TicketGraphViewProps {
  ticketKey: string;
  refreshKey?: string | number;
  onSelectTicket: (key: string) => void;
}

export function TicketGraphView({ ticketKey, refreshKey, onSelectTicket }: TicketGraphViewProps) {
  const [depth, setDepth] = useState(2);
  const [graph, setGraph] = useState<TicketGraphResult | null>(null);

  useEffect(() => {
    let active = true;
    void jiraApi.getGraph(ticketKey, depth).then((res) => {
      if (active) setGraph(res);
    });
    return () => {
      active = false;
    };
  }, [ticketKey, depth, refreshKey]);

  if (!graph) {
    return <div className="py-10 text-center text-xs text-zinc-500">Building normalized graph...</div>;
  }

  const NODE_W = 204;
  const NODE_H = 56;
  const COL_GAP = 320;
  const ROW_GAP = 100;
  const PAD_X = 36;
  const PAD_Y = 36;

  // Group nodes by hop (0, 1, 2, ...) cleanly so edges flow left-to-right without crossing center nodes
  const maxHop = Math.max(0, ...graph.nodes.map((n) => n.hop));
  const columns = new Map<number, typeof graph.nodes>();
  for (let h = 0; h <= maxHop; h++) {
    columns.set(
      h,
      graph.nodes.filter((n) => n.hop === h),
    );
  }

  const maxRows = Math.max(1, ...Array.from(columns.values()).map((c) => c.length));
  const width = Math.max(880, (maxHop + 1) * COL_GAP + PAD_X * 2 - (COL_GAP - NODE_W));
  const height = Math.max(360, maxRows * ROW_GAP + PAD_Y * 2);

  const positions = new Map<string, { x: number; y: number }>();
  for (let h = 0; h <= maxHop; h++) {
    const colNodes = [...(columns.get(h) ?? [])];
    if (h >= 2) {
      // Order deeper-hop nodes by parent Y to eliminate crossing lines
      colNodes.sort((a, b) => {
        const avgY = (key: string) => {
          const linked = graph.edges
            .filter((e) => e.source === key || e.target === key)
            .map((e) => (e.source === key ? e.target : e.source))
            .map((peer) => positions.get(peer)?.y)
            .filter((v): v is number => typeof v === "number");
          return linked.length > 0 ? linked.reduce((s, v) => s + v, 0) / linked.length : 0;
        };
        return avgY(a.ticketKey) - avgY(b.ticketKey);
      });
    }
    const totalColH = colNodes.length * NODE_H + Math.max(0, colNodes.length - 1) * (ROW_GAP - NODE_H);
    const startY = Math.max(PAD_Y, (height - totalColH) / 2);
    const colX = PAD_X + h * COL_GAP;
    colNodes.forEach((n, idx) => {
      positions.set(n.ticketKey, {
        x: colX,
        y: startY + idx * ROW_GAP,
      });
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex items-center gap-2 font-semibold">
          <Network className="h-4 w-4" />
          <span>
            Normalized Graph ({graph.nodes.length} unique nodes, {graph.edges.length} typed edges)
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-zinc-500">Solid = Synced | Dashed = Stub</span>
          <select
            id="jc-graph-depth"
            name="graphDepth"
            aria-label="Graph hop depth"
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value={1}>1-Hop Direct</option>
            <option value={2}>2-Hop Context</option>
            <option value={3}>3-Hop Deep</option>
          </select>
        </div>
      </div>

      <div className="overflow-auto rounded-lg border border-zinc-200 bg-white p-2 dark:border-zinc-800 dark:bg-zinc-950">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-auto min-h-[340px] w-full min-w-[680px]">
          <defs>
            <marker
              id="jc-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="3"
              orient="auto"
            >
              <path d="M0,0 L8,3 L0,6 Z" className="fill-zinc-400 dark:fill-zinc-500" />
            </marker>
          </defs>

          {/* Pass 1: Curved edges behind nodes */}
          {graph.edges.map((e, idx) => {
            const p1 = positions.get(e.source);
            const p2 = positions.get(e.target);
            if (!p1 || !p2) return null;
            const sameCol = Math.abs(p1.x - p2.x) < 10;
            const forward = p2.x >= p1.x;
            const x1 = sameCol ? p1.x + NODE_W : forward ? p1.x + NODE_W : p1.x;
            const y1 = p1.y + NODE_H / 2;
            const x2 = sameCol ? p2.x + NODE_W : forward ? p2.x : p2.x + NODE_W;
            const y2 = p2.y + NODE_H / 2;
            const curveD = sameCol
              ? `M ${x1} ${y1} C ${x1 + 85} ${y1}, ${x2 + 85} ${y2}, ${x2} ${y2}`
              : `M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}`;
            return (
              <path
                key={`edge-${e.source}-${e.target}-${idx}`}
                d={curveD}
                fill="none"
                strokeDasharray={e.origin === "inline_ref" ? "4 3" : undefined}
                markerEnd="url(#jc-arrow)"
                className="stroke-zinc-400 dark:stroke-zinc-600"
                strokeWidth={1.6}
              />
            );
          })}

          {/* Pass 2: Ticket node cards */}
          {graph.nodes.map((n) => {
            const pos = positions.get(n.ticketKey);
            if (!pos) return null;
            const isCenter = n.ticketKey === graph.centerKey;
            const isStub = n.syncState === "stub";
            const summaryText = n.summary || n.status || "Click to inspect";
            const clippedSummary = summaryText.length > 29 ? `${summaryText.slice(0, 28)}...` : summaryText;
            return (
              <g
                key={n.ticketKey}
                transform={`translate(${pos.x}, ${pos.y})`}
                onClick={() => onSelectTicket(n.ticketKey)}
                className="cursor-pointer"
              >
                <rect
                  width={NODE_W}
                  height={NODE_H}
                  rx={8}
                  strokeDasharray={isStub ? "5 3" : undefined}
                  strokeWidth={isCenter ? 2.2 : 1.3}
                  className={
                    isCenter
                      ? "fill-zinc-950 stroke-zinc-950 dark:fill-zinc-100 dark:stroke-zinc-100"
                      : isStub
                        ? "fill-zinc-50 stroke-zinc-400 dark:fill-zinc-900 dark:stroke-zinc-600"
                        : "fill-white stroke-zinc-800 dark:fill-zinc-900 dark:stroke-zinc-300"
                  }
                />
                <text
                  x={12}
                  y={21}
                  className={`font-mono text-[11.5px] font-bold ${
                    isCenter
                      ? "fill-white dark:fill-zinc-950"
                      : "fill-zinc-950 dark:fill-zinc-100"
                  }`}
                >
                  {n.ticketKey} {isStub ? "(STUB)" : ""}
                </text>
                <text
                  x={12}
                  y={39}
                  className={`text-[10px] ${
                    isCenter
                      ? "fill-zinc-300 dark:fill-zinc-700"
                      : "fill-zinc-500 dark:fill-zinc-400"
                  }`}
                >
                  {clippedSummary}
                </text>
              </g>
            );
          })}

          {/* Pass 3: Edge labels anchored cleanly in column gaps above edges */}
          {graph.edges.map((e, idx) => {
            const p1 = positions.get(e.source);
            const p2 = positions.get(e.target);
            if (!p1 || !p2) return null;
            const sameCol = Math.abs(p1.x - p2.x) < 10;
            const forward = p2.x >= p1.x;
            const x1 = sameCol ? p1.x + NODE_W : forward ? p1.x + NODE_W : p1.x;
            const y1 = p1.y + NODE_H / 2;
            const x2 = sameCol ? p2.x + NODE_W : forward ? p2.x : p2.x + NODE_W;
            const y2 = p2.y + NODE_H / 2;
            const lx = sameCol ? x1 + 64 : (x1 + x2) / 2;
            const ly = (y1 + y2) / 2;
            const label = e.relationLabel.length > 16 ? `${e.relationLabel.slice(0, 15)}..` : e.relationLabel;
            const pillW = Math.max(74, label.length * 6.3 + 14);
            return (
              <g key={`lbl-${e.source}-${e.target}-${idx}`} className="pointer-events-none">
                <rect
                  x={lx - pillW / 2}
                  y={ly - 9}
                  width={pillW}
                  height={18}
                  rx={4}
                  className="fill-zinc-100 stroke-zinc-300 dark:fill-zinc-900 dark:stroke-zinc-700"
                />
                <text
                  x={lx}
                  y={ly + 3}
                  textAnchor="middle"
                  className="fill-zinc-700 font-mono text-[9.5px] dark:fill-zinc-300"
                >
                  {label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {graph.nodes
          .filter((n) => n.ticketKey !== graph.centerKey)
          .map((n) => (
            <div
              key={n.ticketKey}
              className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900/60"
            >
              <button
                type="button"
                onClick={() => onSelectTicket(n.ticketKey)}
                className="min-w-0 text-left hover:underline"
              >
                <div className="flex items-center gap-1.5 font-mono font-bold">
                  <span>{n.ticketKey}</span>
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {n.syncState === "stub" ? "STUB" : "SYNCED"}
                  </span>
                </div>
                <div className="truncate text-[11px] text-zinc-500">
                  {n.summary || "Referenced ticket (open in Jira & clip once)"}
                </div>
              </button>
              {n.jiraUrl && (
                <a
                  href={n.jiraUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-zinc-300 px-2 py-1 text-[11px] font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <ExternalLink className="h-3 w-3" />
                  Jira
                </a>
              )}
            </div>
          ))}
      </div>
    </div>
  );
}
