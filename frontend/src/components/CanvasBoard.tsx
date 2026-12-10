"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Circle,
  Diamond,
  Eraser,
  FolderKanban,
  History,
  Link2,
  MessageSquare,
  Minus,
  Moon,
  MousePointer2,
  Pencil,
  Plus,
  Radio,
  Share2,
  Sparkles,
  Square,
  Star,
  StickyNote,
  Sun,
  Trash2
} from "lucide-react";
import { WS_BASE, getToken } from "@/lib/api";
import type {
  CanvasEdge,
  CanvasNode,
  CursorState,
  DrawPoint,
  DrawStroke,
  PeerInfo,
  Role,
  Room,
  User
} from "@/lib/types";
import { ObsidianGraphModal } from "./ObsidianGraphModal";
import { ShareModal } from "./ShareModal";
import { TimeMachineDrawer } from "./TimeMachineDrawer";

type Tool = "select" | "note" | "group" | "link" | "shape" | "draw";
type Side = "top" | "right" | "bottom" | "left";
type ShapeKind = "rect" | "circle" | "diamond" | "star";

const CARD_COLORS = [
  "#007AFF",
  "#34C759",
  "#FF9500",
  "#AF52DE",
  "#FF2D55",
  "#5AC8FA",
  "#6E6E73"
];

const DRAW_COLORS = [
  "#007AFF",
  "#FF2D55",
  "#34C759",
  "#FF9500",
  "#AF52DE",
  "#F5F5F7",
  "#1D1D1F"
];

function renderMarkdownPreview(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    if (line.startsWith("# ")) {
      return (
        <div key={i} className="text-[15px] font-semibold tracking-tight mb-1">
          {line.slice(2)}
        </div>
      );
    }
    if (line.startsWith("## ")) {
      return (
        <div key={i} className="text-[13px] font-semibold mb-0.5">
          {line.slice(3)}
        </div>
      );
    }
    if (line.startsWith("- ")) {
      return (
        <div key={i} className="flex items-start gap-1.5 text-[12px] leading-relaxed">
          <span className="text-[#007AFF] mt-0.5">•</span>
          <span>{highlightInline(line.slice(2))}</span>
        </div>
      );
    }
    return (
      <div key={i} className="text-[12px] leading-relaxed min-h-[16px]">
        {highlightInline(line)}
      </div>
    );
  });
}

function highlightInline(line: string) {
  const parts = line.split(/(\[\[[^\]]+\]\]|#[\p{L}\p{N}_-]+|\*\*[^*]+\*\*)/gu);
  return parts.map((p, idx) => {
    if (p.startsWith("[[") && p.endsWith("]]")) {
      return (
        <span
          key={idx}
          className="px-1 py-0.5 rounded bg-[#AF52DE]/15 text-[#AF52DE] font-medium"
        >
          {p.slice(2, -2)}
        </span>
      );
    }
    if (p.startsWith("#") && p.length > 1) {
      return (
        <span key={idx} className="text-[#007AFF] font-medium">
          {p}
        </span>
      );
    }
    if (p.startsWith("**") && p.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold">
          {p.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{p}</React.Fragment>;
  });
}

function getPortCoords(node: CanvasNode, side: Side) {
  switch (side) {
    case "top":
      return { x: node.x + node.width / 2, y: node.y };
    case "right":
      return { x: node.x + node.width, y: node.y + node.height / 2 };
    case "bottom":
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case "left":
      return { x: node.x, y: node.y + node.height / 2 };
  }
}

function getBezierPath(
  p1: { x: number; y: number },
  s1: Side,
  p2: { x: number; y: number },
  s2: Side
) {
  const dist = Math.max(40, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.4);
  const offset = (p: { x: number; y: number }, s: Side) => {
    if (s === "top") return { x: p.x, y: p.y - dist };
    if (s === "bottom") return { x: p.x, y: p.y + dist };
    if (s === "left") return { x: p.x - dist, y: p.y };
    return { x: p.x + dist, y: p.y };
  };
  const c1 = offset(p1, s1);
  const c2 = offset(p2, s2);
  return `M ${p1.x} ${p1.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`;
}

function pointsToPath(points: DrawPoint[]) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y} L ${points[0].x + 0.1} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    d += ` L ${points[i].x} ${points[i].y}`;
  }
  return d;
}

function renderSVGShape(shape: ShapeKind | undefined, color: string) {
  const stroke = color || "#007AFF";
  switch (shape) {
    case "circle":
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" preserveAspectRatio="none">
          <ellipse
            cx="50"
            cy="50"
            rx="47"
            ry="47"
            fill={stroke}
            fillOpacity="0.14"
            stroke={stroke}
            strokeWidth="2.5"
          />
        </svg>
      );
    case "diamond":
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" preserveAspectRatio="none">
          <polygon
            points="50,3 97,50 50,97 3,50"
            fill={stroke}
            fillOpacity="0.14"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "star":
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <polygon
            points="50,5 63,35 95,38 70,60 78,92 50,75 22,92 30,60 5,38 37,35"
            fill={stroke}
            fillOpacity="0.16"
            stroke={stroke}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 100 100" className="w-full h-full" preserveAspectRatio="none">
          <rect
            x="2.5"
            y="2.5"
            width="95"
            height="95"
            rx="16"
            fill={stroke}
            fillOpacity="0.14"
            stroke={stroke}
            strokeWidth="2.5"
          />
        </svg>
      );
  }
}

export function CanvasBoard({
  initialRoom,
  initialRole,
  currentUser
}: {
  initialRoom: Room;
  initialRole: Role;
  currentUser: User;
}) {
  const [room, setRoom] = useState<Room>(initialRoom);
  const [role] = useState<Role>(initialRole);
  const [nodes, setNodes] = useState<CanvasNode[]>(initialRoom.nodes || []);
  const [edges, setEdges] = useState<CanvasEdge[]>(initialRoom.edges || []);
  const [strokes, setStrokes] = useState<DrawStroke[]>(initialRoom.strokes || []);
  const [activeStroke, setActiveStroke] = useState<DrawStroke | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("circle");
  const [drawColor, setDrawColor] = useState("#007AFF");
  const [drawWidth, setDrawWidth] = useState(4);
  const [viewport, setViewport] = useState({ x: 80, y: 80, zoom: 1 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftEdge, setDraftEdge] = useState<{
    fromNode: string;
    fromSide: Side;
    toX: number;
    toY: number;
  } | null>(null);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [cursors, setCursors] = useState<Record<string, CursorState>>({});
  const [spotlightBanner, setSpotlightBanner] = useState<string | null>(null);
  const [showGraph, setShowGraph] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [commentNodeId, setCommentNodeId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [dark, setDark] = useState(() => {
    if (typeof window === "undefined") return true;
    const saved = localStorage.getItem("atelier_theme");
    return saved ? saved === "dark" : true;
  });

  const wsRef = useRef<WebSocket | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const panState = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const dragNode = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const resizeNode = useRef<{
    id: string;
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);
  const lastCursorSent = useRef(0);

  const canEdit = role === "owner" || role === "editor";
  const canComment = canEdit || role === "commenter";

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("atelier_theme", dark ? "dark" : "light");
  }, [dark]);

  const sendWS = useCallback((type: string, payload?: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
    }
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    const ws = new WebSocket(
      `${WS_BASE}/ws/rooms/${room.id}?token=${encodeURIComponent(token)}`
    );
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        switch (msg.type) {
          case "presence_state":
            setPeers(msg.payload || []);
            break;
          case "presence_join":
            if (msg.sender) {
              setPeers((prev) =>
                prev.some((p) => p.clientId === msg.sender.clientId)
                  ? prev
                  : [...prev, msg.sender]
              );
            }
            break;
          case "presence_leave":
            if (msg.clientId) {
              setPeers((prev) => prev.filter((p) => p.clientId !== msg.clientId));
              setCursors((prev) => {
                const next = { ...prev };
                delete next[msg.clientId];
                return next;
              });
            }
            break;
          case "cursor_move":
            if (msg.sender && msg.payload) {
              setCursors((prev) => ({
                ...prev,
                [msg.clientId]: {
                  clientId: msg.clientId,
                  name: msg.sender.name,
                  color: msg.sender.color,
                  x: msg.payload.x,
                  y: msg.payload.y,
                  lastSeen: Date.now()
                }
              }));
            }
            break;
          case "draw_stroke":
            if (msg.payload) {
              setStrokes((prev) => [...prev, msg.payload as DrawStroke]);
            }
            break;
          case "draw_clear":
            setStrokes([]);
            break;
          case "viewport_spotlight":
            if (msg.payload) {
              setViewport({
                x: msg.payload.x,
                y: msg.payload.y,
                zoom: msg.payload.zoom
              });
              setSpotlightBanner(`Камера синхронизирована с ${msg.sender?.name}`);
              setTimeout(() => setSpotlightBanner(null), 2600);
            }
            break;
          case "node_upsert":
            if (msg.payload) {
              const n = msg.payload as CanvasNode;
              setNodes((prev) => {
                const exists = prev.some((item) => item.id === n.id);
                return exists
                  ? prev.map((item) => (item.id === n.id ? n : item))
                  : [...prev, n];
              });
            }
            break;
          case "node_delete":
            if (msg.payload?.id) {
              const id = msg.payload.id as string;
              setNodes((prev) => prev.filter((n) => n.id !== id));
              setEdges((prev) =>
                prev.filter((e) => e.fromNode !== id && e.toNode !== id)
              );
            }
            break;
          case "edge_upsert":
            if (msg.payload) {
              const e = msg.payload as CanvasEdge;
              setEdges((prev) => {
                const exists = prev.some((item) => item.id === e.id);
                return exists
                  ? prev.map((item) => (item.id === e.id ? e : item))
                  : [...prev, e];
              });
            }
            break;
          case "edge_delete":
            if (msg.payload?.id) {
              setEdges((prev) => prev.filter((e) => e.id !== msg.payload.id));
            }
            break;
          case "node_comment":
            if (msg.payload?.nodeId && msg.payload?.comment) {
              setNodes((prev) =>
                prev.map((n) =>
                  n.id === msg.payload.nodeId
                    ? { ...n, comments: [...(n.comments || []), msg.payload.comment] }
                    : n
                )
              );
            }
            break;
          case "canvas_replace":
            if (msg.payload) {
              setNodes(msg.payload.nodes || []);
              setEdges(msg.payload.edges || []);
            }
            break;
          case "room_title":
            if (msg.payload?.title) {
              setRoom((prev) => ({ ...prev, title: msg.payload.title }));
            }
            break;
        }
      } catch {
      }
    };

    return () => {
      ws.close();
    };
  }, [room.id]);

  const screenToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = boardRef.current?.getBoundingClientRect();
      const left = rect?.left || 0;
      const top = rect?.top || 0;
      return {
        x: (clientX - left - viewport.x) / viewport.zoom,
        y: (clientY - top - viewport.y) / viewport.zoom
      };
    },
    [viewport]
  );

  const upsertNode = useCallback(
    (node: CanvasNode) => {
      setNodes((prev) => {
        const exists = prev.some((n) => n.id === node.id);
        return exists ? prev.map((n) => (n.id === node.id ? node : n)) : [...prev, node];
      });
      sendWS("node_upsert", node);
    },
    [sendWS]
  );

  const deleteNode = useCallback(
    (id: string) => {
      if (!canEdit) return;
      setNodes((prev) => prev.filter((n) => n.id !== id));
      setEdges((prev) => prev.filter((e) => e.fromNode !== id && e.toNode !== id));
      if (selectedId === id) setSelectedId(null);
      sendWS("node_delete", { id });
    },
    [canEdit, selectedId, sendWS]
  );

  const handleBoardPointerDown = (e: React.PointerEvent) => {
    if (e.target !== boardRef.current) return;
    setSelectedId(null);
    setSelectedEdgeId(null);
    setEditingId(null);

    const pt = screenToCanvas(e.clientX, e.clientY);

    if (canEdit && tool === "draw") {
      setActiveStroke({
        id: `s_${Date.now().toString(36)}`,
        color: drawColor,
        width: drawWidth,
        points: [pt]
      });
      return;
    }

    if (
      canEdit &&
      (tool === "note" || tool === "group" || tool === "link" || tool === "shape")
    ) {
      const id = `n_${Date.now().toString(36)}`;
      const newNode: CanvasNode =
        tool === "group"
          ? {
              id,
              type: "group",
              x: pt.x - 180,
              y: pt.y - 120,
              width: 380,
              height: 260,
              label: "Новая группа",
              color: "#6E6E73",
              updatedAt: Date.now()
            }
          : tool === "shape"
          ? {
              id,
              type: "shape",
              shape: shapeKind,
              x: pt.x - 75,
              y: pt.y - 75,
              width: 150,
              height: 150,
              label: "Узел",
              color: "#007AFF",
              updatedAt: Date.now()
            }
          : tool === "link"
          ? {
              id,
              type: "link",
              x: pt.x - 140,
              y: pt.y - 60,
              width: 280,
              height: 120,
              url: "https://obsidian.md",
              label: "Внешний ресурс",
              color: "#AF52DE",
              updatedAt: Date.now()
            }
          : {
              id,
              type: "text",
              x: pt.x - 130,
              y: pt.y - 80,
              width: 260,
              height: 160,
              color: "#007AFF",
              text: "# Новая заметка\n\nДобавьте текст, [[ссылку]] или #тег",
              updatedAt: Date.now()
            };
      upsertNode(newNode);
      setSelectedId(id);
      setTool("select");
      return;
    }

    panState.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: viewport.x,
      origY: viewport.y
    };
  };

  const handleBoardPointerMove = (e: React.PointerEvent) => {
    const pt = screenToCanvas(e.clientX, e.clientY);
    const now = Date.now();
    if (now - lastCursorSent.current > 35) {
      lastCursorSent.current = now;
      sendWS("cursor_move", { x: pt.x, y: pt.y });
    }

    if (activeStroke && canEdit) {
      setActiveStroke((prev) =>
        prev ? { ...prev, points: [...prev.points, pt] } : null
      );
      return;
    }

    if (draftEdge) {
      setDraftEdge((prev) => (prev ? { ...prev, toX: pt.x, toY: pt.y } : null));
      return;
    }

    if (panState.current?.active) {
      const { startX, startY, origX, origY } = panState.current;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      setViewport((v) => ({
        ...v,
        x: origX + dx,
        y: origY + dy
      }));
    }

    if (dragNode.current && canEdit) {
      const d = dragNode.current;
      const dx = (e.clientX - d.startX) / viewport.zoom;
      const dy = (e.clientY - d.startY) / viewport.zoom;
      setNodes((prev) =>
        prev.map((n) =>
          n.id === d.id ? { ...n, x: d.origX + dx, y: d.origY + dy } : n
        )
      );
    }

    if (resizeNode.current && canEdit) {
      const r = resizeNode.current;
      const dx = (e.clientX - r.startX) / viewport.zoom;
      const dy = (e.clientY - r.startY) / viewport.zoom;
      setNodes((prev) =>
        prev.map((n) =>
          n.id === r.id
            ? {
                ...n,
                width: Math.max(120, r.origW + dx),
                height: Math.max(80, r.origH + dy)
              }
            : n
        )
      );
    }
  };

  const handleBoardPointerUp = () => {
    panState.current = null;
    if (activeStroke) {
      if (activeStroke.points.length > 1) {
        setStrokes((prev) => [...prev, activeStroke]);
        sendWS("draw_stroke", activeStroke);
      }
      setActiveStroke(null);
    }
    if (draftEdge) {
      setDraftEdge(null);
    }
    if (dragNode.current) {
      const id = dragNode.current.id;
      dragNode.current = null;
      const node = nodes.find((n) => n.id === id);
      if (node) sendWS("node_upsert", node);
    }
    if (resizeNode.current) {
      const id = resizeNode.current.id;
      resizeNode.current = null;
      const node = nodes.find((n) => n.id === id);
      if (node) sendWS("node_upsert", node);
    }
  };

  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      setViewport((v) => ({
        ...v,
        zoom: Math.min(2.2, Math.max(0.25, Number((v.zoom * factor).toFixed(2))))
      }));
    } else {
      setViewport((v) => ({
        ...v,
        x: v.x - e.deltaX,
        y: v.y - e.deltaY
      }));
    }
  };

  const completeEdge = (targetNodeId: string, targetSide: Side) => {
    if (!draftEdge || !canEdit) return;
    if (draftEdge.fromNode !== targetNodeId) {
      const edge: CanvasEdge = {
        id: `e_${Date.now().toString(36)}`,
        fromNode: draftEdge.fromNode,
        fromSide: draftEdge.fromSide,
        toNode: targetNodeId,
        toSide: targetSide,
        toEnd: "arrow",
        color: "#007AFF"
      };
      setEdges((prev) => [...prev, edge]);
      sendWS("edge_upsert", edge);
    }
    setDraftEdge(null);
  };

  const focusNode = (nodeId: string) => {
    const n = nodes.find((item) => item.id === nodeId);
    if (!n || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    setViewport({
      zoom: 1,
      x: rect.width / 2 - (n.x + n.width / 2),
      y: rect.height / 2 - (n.y + n.height / 2)
    });
    setSelectedId(nodeId);
  };

  const triggerSpotlight = () => {
    sendWS("viewport_spotlight", viewport);
    setSpotlightBanner("Вы собрали всех участников в своей точке экрана");
    setTimeout(() => setSpotlightBanner(null), 2400);
  };

  const addComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentNodeId || !commentDraft.trim() || !canComment) return;
    const comment = {
      id: `cm_${Date.now().toString(36)}`,
      author: currentUser.name,
      color: currentUser.color || "#007AFF",
      text: commentDraft.trim(),
      createdAt: Date.now()
    };
    setNodes((prev) =>
      prev.map((n) =>
        n.id === commentNodeId
          ? { ...n, comments: [...(n.comments || []), comment] }
          : n
      )
    );
    sendWS("node_comment", { nodeId: commentNodeId, comment });
    setCommentDraft("");
  };

  const nodesMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const sortedNodes = useMemo(() => {
    return [...nodes].sort((a, b) => {
      if (a.type === "group" && b.type !== "group") return -1;
      if (a.type !== "group" && b.type === "group") return 1;
      return 0;
    });
  }, [nodes]);

  const selectedEdge = selectedEdgeId
    ? edges.find((e) => e.id === selectedEdgeId) || null
    : null;

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[var(--bg-canvas)]">
      <div
        ref={boardRef}
        onPointerDown={handleBoardPointerDown}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onWheel={handleWheel}
        className={`w-full h-full relative ${
          tool === "draw"
            ? "cursor-crosshair"
            : "cursor-grab active:cursor-grabbing"
        }`}
        style={{
          backgroundImage: `radial-gradient(var(--dot-color) 1.25px, transparent 1.25px)`,
          backgroundSize: `${24 * viewport.zoom}px ${24 * viewport.zoom}px`,
          backgroundPosition: `${viewport.x}px ${viewport.y}px`
        }}
      >
        <div
          className="absolute origin-top-left pointer-events-none"
          style={{
            transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`
          }}
        >
          <svg className="overflow-visible pointer-events-auto" width="1" height="1">
            <defs>
              {CARD_COLORS.map((c) => (
                <marker
                  key={c}
                  id={`arrow-${c.replace("#", "")}`}
                  markerWidth="8"
                  markerHeight="6"
                  refX="7"
                  refY="3"
                  orient="auto"
                >
                  <polygon points="0 0, 8 3, 0 6" fill={c} />
                </marker>
              ))}
            </defs>

            {edges.map((e) => {
              const from = nodesMap.get(e.fromNode);
              const to = nodesMap.get(e.toNode);
              if (!from || !to) return null;
              const s1 = (e.fromSide || "right") as Side;
              const s2 = (e.toSide || "left") as Side;
              const p1 = getPortCoords(from, s1);
              const p2 = getPortCoords(to, s2);
              const path = getBezierPath(p1, s1, p2, s2);
              const edgeColor = e.color || "#007AFF";
              const isSel = selectedEdgeId === e.id;
              return (
                <g
                  key={e.id}
                  className="cursor-pointer"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedId(null);
                    setSelectedEdgeId(e.id);
                  }}
                >
                  <path
                    d={path}
                    fill="none"
                    stroke={edgeColor}
                    strokeWidth={isSel ? 3.5 : 2}
                    strokeOpacity={isSel ? 1 : 0.72}
                    markerEnd={
                      e.toEnd !== "none"
                        ? `url(#arrow-${edgeColor.replace("#", "")})`
                        : undefined
                    }
                  />
                  <path d={path} fill="none" stroke="transparent" strokeWidth={14} />
                </g>
              );
            })}

            {draftEdge &&
              (() => {
                const from = nodesMap.get(draftEdge.fromNode);
                if (!from) return null;
                const p1 = getPortCoords(from, draftEdge.fromSide);
                const path = getBezierPath(
                  p1,
                  draftEdge.fromSide,
                  { x: draftEdge.toX, y: draftEdge.toY },
                  "left"
                );
                return (
                  <path
                    d={path}
                    fill="none"
                    stroke="#007AFF"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                );
              })()}

            {strokes.map((s) => (
              <path
                key={s.id}
                d={pointsToPath(s.points)}
                fill="none"
                stroke={s.color}
                strokeWidth={s.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {activeStroke && (
              <path
                d={pointsToPath(activeStroke.points)}
                fill="none"
                stroke={activeStroke.color}
                strokeWidth={activeStroke.width}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
          </svg>

          {sortedNodes.map((n) => {
            const isSelected = selectedId === n.id;
            const isEditing = editingId === n.id;
            const isGroup = n.type === "group";
            const isShape = n.type === "shape";
            const accent = n.color || "#007AFF";

            const sides: Array<{ side: Side; cls: string }> = [
              { side: "top", cls: "-top-2 left-1/2 -translate-x-1/2" },
              { side: "right", cls: "-right-2 top-1/2 -translate-y-1/2" },
              { side: "bottom", cls: "-bottom-2 left-1/2 -translate-x-1/2" },
              { side: "left", cls: "-left-2 top-1/2 -translate-y-1/2" }
            ];

            return (
              <div
                key={n.id}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (tool === "draw") return;
                  setSelectedEdgeId(null);
                  setSelectedId(n.id);
                  if (canEdit && !isEditing) {
                    dragNode.current = {
                      id: n.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      origX: n.x,
                      origY: n.y
                    };
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (canEdit) setEditingId(n.id);
                }}
                style={{
                  left: n.x,
                  top: n.y,
                  width: n.width,
                  height: n.height,
                  borderColor: isSelected ? accent : undefined
                }}
                className={`group animate-pop-in absolute pointer-events-auto rounded-2xl transition-all duration-150 ${
                  isGroup
                    ? "bg-black/[0.025] dark:bg-white/[0.03] border-2 border-dashed border-black/15 dark:border-white/15"
                    : isShape
                    ? "flex items-center justify-center"
                    : "apple-card p-4"
                } ${isSelected ? "ring-2 ring-[#007AFF]/50" : ""}`}
              >
                {isGroup ? (
                  <div className="px-3 py-2 text-xs font-semibold flex items-center gap-2" style={{ color: accent }}>
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} />
                    {isEditing ? (
                      <input
                        autoFocus
                        value={n.label || ""}
                        onChange={(e) =>
                          upsertNode({ ...n, label: e.target.value })
                        }
                        onBlur={() => setEditingId(null)}
                        className="bg-transparent outline-none w-full text-[var(--text-primary)]"
                      />
                    ) : (
                      n.label || "Группа"
                    )}
                  </div>
                ) : isShape ? (
                  <div className="relative w-full h-full flex items-center justify-center">
                    <div className="absolute inset-0">
                      {renderSVGShape(n.shape, accent)}
                    </div>
                    {isEditing ? (
                      <input
                        autoFocus
                        value={n.label || ""}
                        onChange={(e) =>
                          upsertNode({ ...n, label: e.target.value })
                        }
                        onBlur={() => setEditingId(null)}
                        className="relative z-10 w-4/5 text-center bg-transparent outline-none text-xs font-semibold"
                      />
                    ) : (
                      <span className="relative z-10 text-xs font-semibold text-center px-3">
                        {n.label || "Узел"}
                      </span>
                    )}
                  </div>
                ) : n.type === "link" ? (
                  <div className="h-full flex flex-col justify-between">
                    <div
                      className="flex items-center gap-2 text-xs font-semibold"
                      style={{ color: accent }}
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{n.label || "Ссылка"}</span>
                    </div>
                    {isEditing ? (
                      <input
                        autoFocus
                        value={n.url || ""}
                        onChange={(e) => upsertNode({ ...n, url: e.target.value })}
                        onBlur={() => setEditingId(null)}
                        className="text-xs bg-black/5 dark:bg-white/10 px-2 py-1 rounded-lg outline-none"
                      />
                    ) : (
                      <a
                        href={n.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-[#007AFF] underline truncate"
                      >
                        {n.url}
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="h-full flex flex-col">
                    <div
                      className="w-8 h-1 rounded-full mb-2.5 transition-colors"
                      style={{ backgroundColor: accent }}
                    />
                    {isEditing ? (
                      <textarea
                        autoFocus
                        value={n.text || ""}
                        onChange={(e) =>
                          upsertNode({ ...n, text: e.target.value })
                        }
                        onBlur={() => setEditingId(null)}
                        className="flex-1 w-full resize-none bg-transparent outline-none text-xs leading-relaxed"
                      />
                    ) : (
                      <div className="flex-1 overflow-y-auto space-y-0.5">
                        {renderMarkdownPreview(n.text || "")}
                      </div>
                    )}
                  </div>
                )}

                {canEdit &&
                  sides.map((p) => (
                    <button
                      key={p.side}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const pt = screenToCanvas(e.clientX, e.clientY);
                        setDraftEdge({
                          fromNode: n.id,
                          fromSide: p.side,
                          toX: pt.x,
                          toY: pt.y
                        });
                      }}
                      onPointerUp={(e) => {
                        e.stopPropagation();
                        completeEdge(n.id, p.side);
                      }}
                      title="Протяните связь"
                      className={`absolute ${p.cls} w-4 h-4 rounded-full bg-white dark:bg-neutral-800 border-2 border-[#007AFF] shadow-sm transition-all duration-150 hover:scale-125 ${
                        draftEdge || isSelected
                          ? "opacity-100 scale-100"
                          : "opacity-0 group-hover:opacity-100 scale-75 group-hover:scale-100"
                      }`}
                    />
                  ))}

                {isSelected && (
                  <div className="animate-pop-in absolute -top-11 left-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full apple-glass">
                    {canEdit &&
                      CARD_COLORS.map((c) => (
                        <button
                          key={c}
                          onClick={(e) => {
                            e.stopPropagation();
                            upsertNode({ ...n, color: c });
                          }}
                          className={`w-3.5 h-3.5 rounded-full border border-white/70 transition-transform hover:scale-125 ${
                            accent === c ? "ring-2 ring-offset-1 ring-[#007AFF]" : ""
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      ))}
                    {canComment && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setCommentNodeId(commentNodeId === n.id ? null : n.id);
                        }}
                        className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[var(--text-primary)]"
                        title="Комментарии"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                      </button>
                    )}
                    {canEdit && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNode(n.id);
                        }}
                        className="p-1 rounded-full hover:bg-red-500/15 text-red-500"
                        title="Удалить"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {(n.comments?.length || 0) > 0 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setCommentNodeId(n.id);
                    }}
                    className="absolute -bottom-2.5 right-3 px-2 py-0.5 rounded-full bg-[#007AFF] text-white text-[10px] font-medium shadow"
                  >
                    {n.comments?.length}
                  </button>
                )}

                {canEdit && isSelected && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      resizeNode.current = {
                        id: n.id,
                        startX: e.clientX,
                        startY: e.clientY,
                        origW: n.width,
                        origH: n.height
                      };
                    }}
                    className="absolute right-1.5 bottom-1.5 w-3 h-3 rounded-br-xl cursor-nwse-resize bg-black/20 dark:bg-white/30"
                  />
                )}
              </div>
            );
          })}

          {Object.values(cursors).map((c) => (
            <div
              key={c.clientId}
              className="absolute pointer-events-none transition-transform duration-75"
              style={{
                transform: `translate(${c.x}px, ${c.y}px)`
              }}
            >
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path
                  d="M3 2L17 9.5L10.2 11.4L7.8 18L3 2Z"
                  fill={c.color}
                  stroke="white"
                  strokeWidth="1.5"
                />
              </svg>
              <span
                className="ml-3 -mt-1 inline-block px-2 py-0.5 rounded-full text-[11px] font-medium text-white shadow"
                style={{ backgroundColor: c.color }}
              >
                {c.name}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="fixed top-4 left-4 right-4 z-30 flex items-center justify-between pointer-events-none">
        <div className="apple-glass rounded-full px-4 py-2 flex items-center gap-3 pointer-events-auto">
          <div className="w-2.5 h-2.5 rounded-full bg-[#34C759]" />
          <input
            value={room.title}
            disabled={!canEdit}
            onChange={(e) => {
              const title = e.target.value;
              setRoom((prev) => ({ ...prev, title }));
              sendWS("room_title", { title });
            }}
            className="bg-transparent text-sm font-semibold outline-none w-44 truncate"
          />
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-[var(--text-secondary)] capitalize">
            {role}
          </span>
        </div>

        <div className="apple-glass rounded-full p-1 flex items-center gap-1 pointer-events-auto">
          <button
            onClick={() => setShowGraph(false)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition ${
              !showGraph
                ? "bg-white dark:bg-white/15 shadow-sm"
                : "text-[var(--text-secondary)]"
            }`}
          >
            Холст
          </button>
          <button
            onClick={() => setShowGraph(true)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition ${
              showGraph
                ? "bg-white dark:bg-white/15 shadow-sm"
                : "text-[var(--text-secondary)]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#AF52DE]" />
            Graph View
          </button>
        </div>

        <div className="apple-glass rounded-full px-3 py-1.5 flex items-center gap-2 pointer-events-auto">
          <div className="flex -space-x-2 mr-1">
            {peers.slice(0, 5).map((p) => (
              <div
                key={p.clientId}
                title={`${p.name} (${p.role})`}
                className="w-7 h-7 rounded-full border-2 border-white dark:border-neutral-900 flex items-center justify-center text-[11px] font-semibold text-white"
                style={{ backgroundColor: p.color }}
              >
                {p.name.slice(0, 1).toUpperCase()}
              </div>
            ))}
          </div>

          <button
            onClick={triggerSpotlight}
            className="p-1.5 rounded-full hover:bg-black/8 dark:hover:bg-white/10 transition"
            title="Spotlight: собрать всех здесь"
          >
            <Radio className="w-4 h-4 text-[#FF9500]" />
          </button>

          <button
            onClick={() => setShowHistory((v) => !v)}
            className="p-1.5 rounded-full hover:bg-black/8 dark:hover:bg-white/10 transition"
            title="Time Machine"
          >
            <History className="w-4 h-4" />
          </button>

          <button
            onClick={() => setDark((d) => !d)}
            className="p-1.5 rounded-full hover:bg-black/8 dark:hover:bg-white/10 transition"
            title="Тема"
          >
            {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setShowShare(true)}
            className="px-3.5 py-1.5 rounded-full bg-[#007AFF] text-white text-xs font-medium flex items-center gap-1.5 hover:brightness-110 transition"
          >
            <Share2 className="w-3.5 h-3.5" />
            Поделиться
          </button>
        </div>
      </div>

      {spotlightBanner && (
        <div className="animate-pop-in fixed top-20 left-1/2 -translate-x-1/2 z-40 apple-glass px-4 py-2 rounded-full text-xs font-medium">
          {spotlightBanner}
        </div>
      )}

      {selectedEdge && canEdit && (
        <div className="animate-pop-in fixed bottom-20 left-1/2 -translate-x-1/2 z-30 apple-glass rounded-full px-3 py-1.5 flex items-center gap-2">
          <span className="text-[11px] text-[var(--text-secondary)]">Связь:</span>
          {CARD_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => {
                const updated = { ...selectedEdge, color: c };
                setEdges((prev) =>
                  prev.map((item) => (item.id === updated.id ? updated : item))
                );
                sendWS("edge_upsert", updated);
              }}
              className="w-3.5 h-3.5 rounded-full border border-white/60 hover:scale-125 transition"
              style={{ backgroundColor: c }}
            />
          ))}
          <button
            onClick={() => {
              setEdges((prev) => prev.filter((item) => item.id !== selectedEdge.id));
              sendWS("edge_delete", { id: selectedEdge.id });
              setSelectedEdgeId(null);
            }}
            className="p-1 rounded-full hover:bg-red-500/15 text-red-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tool === "draw" && canEdit && (
        <div className="animate-pop-in fixed bottom-20 left-1/2 -translate-x-1/2 z-30 apple-glass rounded-full px-3.5 py-2 flex items-center gap-2.5">
          {DRAW_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setDrawColor(c)}
              className={`w-4 h-4 rounded-full border border-white/60 transition-transform hover:scale-125 ${
                drawColor === c ? "ring-2 ring-[#007AFF] scale-110" : ""
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <div className="w-px h-4 bg-black/10 dark:bg-white/15" />
          {[2, 4, 8].map((w) => (
            <button
              key={w}
              onClick={() => setDrawWidth(w)}
              className={`px-2 py-0.5 rounded-full text-[11px] font-medium transition ${
                drawWidth === w
                  ? "bg-[#007AFF] text-white"
                  : "hover:bg-black/8 dark:hover:bg-white/10"
              }`}
            >
              {w}px
            </button>
          ))}
          <div className="w-px h-4 bg-black/10 dark:bg-white/15" />
          <button
            onClick={() => {
              setStrokes([]);
              sendWS("draw_clear");
            }}
            className="p-1.5 rounded-full hover:bg-red-500/15 text-red-500 transition"
            title="Очистить рисунки"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tool === "shape" && canEdit && (
        <div className="animate-pop-in fixed bottom-20 left-1/2 -translate-x-1/2 z-30 apple-glass rounded-full px-2.5 py-1.5 flex items-center gap-1">
          {[
            { id: "circle", icon: Circle, label: "Круг" },
            { id: "rect", icon: Square, label: "Блок" },
            { id: "diamond", icon: Diamond, label: "Ромб" },
            { id: "star", icon: Star, label: "Звезда" }
          ].map((s) => {
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                onClick={() => setShapeKind(s.id as ShapeKind)}
                className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1 transition ${
                  shapeKind === s.id
                    ? "bg-[#007AFF] text-white"
                    : "hover:bg-black/8 dark:hover:bg-white/10"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{s.label}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-30 apple-glass rounded-full px-2.5 py-2 flex items-center gap-1">
        {[
          { id: "select", icon: MousePointer2, label: "Выбор" },
          ...(canEdit
            ? [
                { id: "note", icon: StickyNote, label: "Заметка" },
                { id: "shape", icon: Circle, label: "Фигура" },
                { id: "group", icon: FolderKanban, label: "Группа" },
                { id: "link", icon: Link2, label: "Ссылка" },
                { id: "draw", icon: Pencil, label: "Кисть" }
              ]
            : [])
        ].map((item) => {
          const Icon = item.icon;
          const active = tool === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTool(item.id as Tool)}
              className={`px-3 py-2 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all duration-150 ${
                active
                  ? "bg-[#007AFF] text-white shadow-sm scale-[1.03]"
                  : "hover:bg-black/8 dark:hover:bg-white/10"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="hidden sm:inline">{item.label}</span>
            </button>
          );
        })}

        <div className="w-px h-5 bg-black/10 dark:bg-white/15 mx-1" />

        <button
          onClick={() =>
            setViewport((v) => ({ ...v, zoom: Math.max(0.25, v.zoom - 0.15) }))
          }
          className="p-2 rounded-full hover:bg-black/8 dark:hover:bg-white/10"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="text-xs w-11 text-center font-medium">
          {Math.round(viewport.zoom * 100)}%
        </span>
        <button
          onClick={() =>
            setViewport((v) => ({ ...v, zoom: Math.min(2.2, v.zoom + 0.15) }))
          }
          className="p-2 rounded-full hover:bg-black/8 dark:hover:bg-white/10"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {commentNodeId && (
        <div className="animate-pop-in fixed left-4 bottom-20 w-80 z-40 apple-glass rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Комментарии к карточке</span>
            <button
              onClick={() => setCommentNodeId(null)}
              className="text-[var(--text-secondary)] hover:underline"
            >
              Закрыть
            </button>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {(nodesMap.get(commentNodeId)?.comments || []).map((cm) => (
              <div
                key={cm.id}
                className="p-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] text-xs"
              >
                <div className="font-semibold" style={{ color: cm.color }}>
                  {cm.author}
                </div>
                <div className="mt-0.5">{cm.text}</div>
              </div>
            ))}
          </div>
          {canComment && (
            <form onSubmit={addComment} className="flex gap-2">
              <input
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder="Написать комментарий..."
                className="flex-1 px-3 py-1.5 rounded-xl bg-black/5 dark:bg-white/10 text-xs outline-none"
              />
              <button className="px-3 py-1.5 rounded-xl bg-[#007AFF] text-white text-xs font-medium">
                Отпр.
              </button>
            </form>
          )}
        </div>
      )}

      {showGraph && (
        <ObsidianGraphModal
          nodes={nodes}
          edges={edges}
          onClose={() => setShowGraph(false)}
          onFocusNode={focusNode}
        />
      )}

      {showShare && (
        <ShareModal
          room={room}
          role={role}
          onClose={() => setShowShare(false)}
          onRoomUpdated={(updated) => {
            setRoom(updated);
            if (updated.nodes) setNodes(updated.nodes);
            if (updated.edges) setEdges(updated.edges);
          }}
        />
      )}

      {showHistory && (
        <TimeMachineDrawer
          room={room}
          role={role}
          onClose={() => setShowHistory(false)}
          onRoomUpdated={(updated) => {
            setRoom(updated);
            if (updated.nodes) setNodes(updated.nodes);
            if (updated.edges) setEdges(updated.edges);
          }}
        />
      )}
    </div>
  );
}
