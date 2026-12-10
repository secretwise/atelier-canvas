"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { API_BASE } from "@/lib/api";
import type { CanvasEdge, CanvasNode } from "@/lib/types";

export default function EmbedPage() {
  const params = useParams<{ roomId: string }>();
  const [data, setData] = useState<{
    id: string;
    title: string;
    nodes: CanvasNode[];
    edges: CanvasEdge[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vp, setVp] = useState({ x: 40, y: 40, zoom: 0.9 });

  useEffect(() => {
    fetch(`${API_BASE}/api/rooms/${params.roomId}/public`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Forbidden");
        setData(j);
      })
      .catch((e) => setError((e as Error).message));
  }, [params.roomId]);

  if (error) {
    return (
      <div className="h-screen flex items-center justify-center text-xs text-[var(--text-secondary)]">
        {error}
      </div>
    );
  }
  if (!data) {
    return (
      <div className="h-screen flex items-center justify-center text-xs text-[var(--text-secondary)]">
        Загрузка...
      </div>
    );
  }

  const map = new Map(data.nodes.map((n) => [n.id, n]));

  return (
    <div
      className="relative w-screen h-screen overflow-hidden bg-[var(--bg-canvas)]"
      onWheel={(e) => {
        setVp((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }}
      style={{
        backgroundImage:
          "radial-gradient(var(--dot-color) 1.25px, transparent 1.25px)",
        backgroundSize: `${24 * vp.zoom}px ${24 * vp.zoom}px`,
        backgroundPosition: `${vp.x}px ${vp.y}px`
      }}
    >
      <div
        className="absolute origin-top-left"
        style={{
          transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`
        }}
      >
        <svg className="overflow-visible" width="1" height="1">
          {data.edges.map((e) => {
            const a = map.get(e.fromNode);
            const b = map.get(e.toNode);
            if (!a || !b) return null;
            const x1 = a.x + a.width;
            const y1 = a.y + a.height / 2;
            const x2 = b.x;
            const y2 = b.y + b.height / 2;
            const dx = Math.abs(x2 - x1) * 0.5;
            return (
              <path
                key={e.id}
                d={`M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke={e.color || "#007AFF"}
                strokeWidth={2}
                strokeOpacity={0.65}
              />
            );
          })}
        </svg>
        {data.nodes.map((n) => (
          <div
            key={n.id}
            style={{ left: n.x, top: n.y, width: n.width, height: n.height }}
            className={
              n.type === "group"
                ? "absolute rounded-2xl border-2 border-dashed border-black/15 p-3 text-xs font-semibold text-[var(--text-secondary)]"
                : "absolute apple-card rounded-2xl p-4 text-xs whitespace-pre-wrap overflow-auto"
            }
          >
            {n.type !== "group" && (
              <div
                className="w-8 h-1 rounded-full mb-2"
                style={{ backgroundColor: n.color || "#007AFF" }}
              />
            )}
            {n.text || n.label || n.url}
          </div>
        ))}
      </div>
      <a
        href={`/c/${data.id}`}
        target="_blank"
        rel="noreferrer"
        className="fixed bottom-3 right-3 apple-glass px-3 py-1.5 rounded-full text-[11px] font-medium hover:brightness-95"
      >
        {data.title} · Открыть в Atelier
      </a>
    </div>
  );
}
