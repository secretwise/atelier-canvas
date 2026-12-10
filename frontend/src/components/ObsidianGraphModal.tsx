"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, Sparkles, X } from "lucide-react";
import type { CanvasEdge, CanvasNode } from "@/lib/types";

interface GraphNode {
  id: string;
  label: string;
  color: string;
  tags: string[];
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
}

interface GraphLink {
  source: string;
  target: string;
  kind: "edge" | "wikilink";
}

function extractTitle(n: CanvasNode): string {
  if (n.label) return n.label;
  if (n.text) {
    const first = n.text.split("\n")[0].replace(/^#+\s*/, "").trim();
    return first.slice(0, 32) || "Untitled";
  }
  return n.url || n.id;
}

function extractTags(n: CanvasNode): string[] {
  const set = new Set<string>(n.tags || []);
  const text = n.text || "";
  const matches = text.match(/#[\p{L}\p{N}_-]+/gu);
  if (matches) {
    for (const m of matches) set.add(m.slice(1).toLowerCase());
  }
  return Array.from(set);
}

export function ObsidianGraphModal({
  nodes,
  edges,
  onClose,
  onFocusNode
}: {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  onClose: () => void;
  onFocusNode: (nodeId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const animRef = useRef<number | null>(null);

  const { graphNodes, graphLinks, allTags } = useMemo(() => {
    const titleToId = new Map<string, string>();
    const gNodes: GraphNode[] = nodes.map((n, idx) => {
      const title = extractTitle(n);
      titleToId.set(title.toLowerCase(), n.id);
      const angle = (idx / Math.max(1, nodes.length)) * Math.PI * 2;
      return {
        id: n.id,
        label: title,
        color: n.color || "#007AFF",
        tags: extractTags(n),
        x: 420 + Math.cos(angle) * 180,
        y: 280 + Math.sin(angle) * 140,
        vx: 0,
        vy: 0,
        degree: 0
      };
    });

    const links: GraphLink[] = [];
    const seen = new Set<string>();
    for (const e of edges) {
      const key = `${e.fromNode}->${e.toNode}`;
      if (!seen.has(key)) {
        seen.add(key);
        links.push({ source: e.fromNode, target: e.toNode, kind: "edge" });
      }
    }

    for (const n of nodes) {
      const matches = (n.text || "").match(/\[\[([^\]]+)\]\]/g);
      if (matches) {
        for (const raw of matches) {
          const targetName = raw.slice(2, -2).trim().toLowerCase();
          const targetId = titleToId.get(targetName);
          if (targetId && targetId !== n.id) {
            const key = `${n.id}->${targetId}`;
            if (!seen.has(key)) {
              seen.add(key);
              links.push({ source: n.id, target: targetId, kind: "wikilink" });
            }
          }
        }
      }
    }

    const deg = new Map<string, number>();
    for (const l of links) {
      deg.set(l.source, (deg.get(l.source) || 0) + 1);
      deg.set(l.target, (deg.get(l.target) || 0) + 1);
    }
    const tagSet = new Set<string>();
    for (const gn of gNodes) {
      gn.degree = deg.get(gn.id) || 0;
      for (const t of gn.tags) tagSet.add(t);
    }

    return { graphNodes: gNodes, graphLinks: links, allTags: Array.from(tagSet) };
  }, [nodes, edges]);

  useEffect(() => {
    const simNodes = graphNodes.map((n) => ({ ...n }));
    const byId = new Map(simNodes.map((n) => [n.id, n]));
    let frame = 0;

    const tick = () => {
      frame++;
      for (let i = 0; i < simNodes.length; i++) {
        for (let j = i + 1; j < simNodes.length; j++) {
          const a = simNodes[i];
          const b = simNodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy + 0.01;
          const dist = Math.sqrt(distSq);
          const force = 3800 / distSq;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }

      for (const l of graphLinks) {
        const a = byId.get(l.source);
        const b = byId.get(l.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const target = 135;
        const pull = (dist - target) * 0.035;
        const fx = (dx / dist) * pull;
        const fy = (dy / dist) * pull;
        a.vx += fx;
        a.vy += fy;
        b.vx -= fx;
        b.vy -= fy;
      }

      const nextPos: Record<string, { x: number; y: number }> = {};
      for (const n of simNodes) {
        n.vx += (420 - n.x) * 0.008;
        n.vy += (280 - n.y) * 0.008;
        n.vx *= 0.84;
        n.vy *= 0.84;
        n.x += n.vx;
        n.y += n.vy;
        nextPos[n.id] = { x: n.x, y: n.y };
      }
      setPositions(nextPos);
      if (frame < 180) {
        animRef.current = requestAnimationFrame(tick);
      }
    };

    animRef.current = requestAnimationFrame(tick);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [graphNodes, graphLinks]);

  const filteredIds = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    return new Set(
      graphNodes
        .filter(
          (n) =>
            n.label.toLowerCase().includes(q) ||
            n.tags.some((t) => `#${t}`.includes(q) || t.includes(q))
        )
        .map((n) => n.id)
    );
  }, [graphNodes, query]);

  const connectedToHover = useMemo(() => {
    if (!hoveredId) return null;
    const set = new Set<string>([hoveredId]);
    for (const l of graphLinks) {
      if (l.source === hoveredId) set.add(l.target);
      if (l.target === hoveredId) set.add(l.source);
    }
    return set;
  }, [hoveredId, graphLinks]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-md p-4">
      <div className="apple-glass w-full max-w-4xl rounded-3xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#007AFF]" />
            <h2 className="text-[15px] font-semibold tracking-tight">
              Obsidian Graph View
            </h2>
            <span className="text-xs px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[var(--text-secondary)]">
              {graphNodes.length} узлов · {graphLinks.length} связей
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Поиск или #тег..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-full bg-black/5 dark:bg-white/10 outline-none focus:ring-2 focus:ring-[#007AFF]/40 w-48"
              />
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-black/8 dark:hover:bg-white/10 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {allTags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-6 py-2.5 border-b border-black/5 dark:border-white/5">
            {allTags.map((t) => (
              <button
                key={t}
                onClick={() => setQuery(query === `#${t}` ? "" : `#${t}`)}
                className={`text-[11px] px-2.5 py-0.5 rounded-full transition ${
                  query === `#${t}`
                    ? "bg-[#007AFF] text-white"
                    : "bg-black/5 dark:bg-white/10 text-[var(--text-secondary)] hover:bg-black/10"
                }`}
              >
                #{t}
              </button>
            ))}
          </div>
        )}

        <div className="relative h-[520px] w-full bg-[var(--bg-canvas)]">
          <svg className="w-full h-full" viewBox="0 0 840 560">
            {graphLinks.map((l, idx) => {
              const a = positions[l.source];
              const b = positions[l.target];
              if (!a || !b) return null;
              const dimmed =
                (connectedToHover &&
                  (!connectedToHover.has(l.source) || !connectedToHover.has(l.target))) ||
                (filteredIds && (!filteredIds.has(l.source) || !filteredIds.has(l.target)));
              return (
                <line
                  key={idx}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={l.kind === "wikilink" ? "#AF52DE" : "currentColor"}
                  strokeOpacity={dimmed ? 0.08 : l.kind === "wikilink" ? 0.55 : 0.28}
                  strokeDasharray={l.kind === "wikilink" ? "4 4" : undefined}
                  strokeWidth={1.5}
                />
              );
            })}

            {graphNodes.map((n) => {
              const p = positions[n.id];
              if (!p) return null;
              const r = Math.min(18, 7 + n.degree * 2.2);
              const dimmed =
                (connectedToHover && !connectedToHover.has(n.id)) ||
                (filteredIds && !filteredIds.has(n.id));
              return (
                <g
                  key={n.id}
                  transform={`translate(${p.x}, ${p.y})`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(n.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => {
                    onFocusNode(n.id);
                    onClose();
                  }}
                  style={{ opacity: dimmed ? 0.2 : 1, transition: "opacity 0.15s" }}
                >
                  <circle
                    r={r + 4}
                    fill={n.color}
                    fillOpacity={hoveredId === n.id ? 0.22 : 0}
                  />
                  <circle r={r} fill={n.color} />
                  <text
                    y={r + 14}
                    textAnchor="middle"
                    className="fill-[var(--text-primary)] text-[11px] font-medium select-none"
                  >
                    {n.label}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="absolute bottom-3 left-4 text-[11px] text-[var(--text-secondary)]">
            Пунктир — [[wikilinks]], сплошная — связи холста. Нажмите на узел для перехода.
          </div>
        </div>
      </div>
    </div>
  );
}
