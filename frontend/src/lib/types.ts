export type Role = "owner" | "editor" | "commenter" | "viewer";

export interface User {
  id: string;
  name: string;
  email?: string;
  color: string;
  isGuest?: boolean;
}

export interface NodeComment {
  id: string;
  author: string;
  color: string;
  text: string;
  createdAt: number;
}

export interface DrawPoint {
  x: number;
  y: number;
}

export interface DrawStroke {
  id: string;
  color: string;
  width: number;
  points: DrawPoint[];
}

export interface CanvasNode {
  id: string;
  type: "text" | "group" | "link" | "file" | "shape";
  shape?: "rect" | "circle" | "diamond" | "star";
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  text?: string;
  label?: string;
  url?: string;
  tags?: string[];
  comments?: NodeComment[];
  updatedAt: number;
}

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide?: "top" | "right" | "bottom" | "left";
  toNode: string;
  toSide?: "top" | "right" | "bottom" | "left";
  color?: string;
  label?: string;
  toEnd?: "arrow" | "none";
}

export interface Snapshot {
  id: string;
  label: string;
  author: string;
  createdAt: string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface RoomMember {
  userId: string;
  name: string;
  email: string;
  role: Role;
}

export interface RoomSettings {
  hasPassword: boolean;
  defaultRole: Role;
  expiresAt?: string;
  maxUses?: number;
  useCount: number;
  allowGuests: boolean;
}

export interface Room {
  id: string;
  title: string;
  ownerId: string;
  settings: RoomSettings;
  members: Record<string, RoomMember>;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  strokes?: DrawStroke[];
  snapshots: Snapshot[];
  createdAt: string;
  updatedAt: string;
}

export interface PeerInfo {
  clientId: string;
  userId: string;
  name: string;
  color: string;
  role: Role;
}

export interface CursorState {
  clientId: string;
  name: string;
  color: string;
  x: number;
  y: number;
  lastSeen: number;
}

export interface LaserPoint {
  id: string;
  x: number;
  y: number;
  color: string;
  createdAt: number;
}
