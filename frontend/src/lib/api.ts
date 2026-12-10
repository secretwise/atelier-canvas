import type { CanvasEdge, CanvasNode, Role, Room, Snapshot, User } from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL ||
  API_BASE.replace(/^http/, "ws");

const TOKEN_KEY = "atelier_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined)
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export async function register(name: string, email: string, password: string) {
  const res = await request<{ token: string; user: User }>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password })
  });
  setToken(res.token);
  return res;
}

export async function login(email: string, password: string) {
  const res = await request<{ token: string; user: User }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password })
  });
  setToken(res.token);
  return res;
}

export async function guestAuth(name: string) {
  const res = await request<{ token: string; user: User }>("/api/auth/guest", {
    method: "POST",
    body: JSON.stringify({ name })
  });
  setToken(res.token);
  return res;
}

export async function fetchMe() {
  return request<User>("/api/auth/me");
}

export async function listRooms() {
  return request<
    Array<{
      id: string;
      title: string;
      hasPassword: boolean;
      nodeCount: number;
      updatedAt: string;
      role: Role;
    }>
  >("/api/rooms");
}

export async function createRoom(payload: {
  title: string;
  password?: string;
  defaultRole?: Role;
  allowGuests?: boolean;
  ttlHours?: number;
  maxUses?: number;
}) {
  return request<Room>("/api/rooms", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function getRoomAccess(roomId: string) {
  return request<{
    id: string;
    title: string;
    hasPassword: boolean;
    allowGuests: boolean;
    defaultRole: Role;
    expiresAt?: string;
  }>(`/api/rooms/${roomId}`);
}

export async function joinRoom(roomId: string, password?: string) {
  return request<{ room: Room; role: Role }>(`/api/rooms/${roomId}/join`, {
    method: "POST",
    body: JSON.stringify({ password: password || "" })
  });
}

export async function updateRoomSettings(
  roomId: string,
  payload: {
    title?: string;
    password?: string;
    clearPassword?: boolean;
    defaultRole?: Role;
    allowGuests?: boolean;
    ttlHours?: number;
    maxUses?: number;
  }
) {
  return request<Room>(`/api/rooms/${roomId}/settings`, {
    method: "PATCH",
    body: JSON.stringify(payload)
  });
}

export async function updateMemberRole(
  roomId: string,
  userId: string,
  role: Role,
  remove = false
) {
  return request(`/api/rooms/${roomId}/members`, {
    method: "PATCH",
    body: JSON.stringify({ userId, role, remove })
  });
}

export async function createSnapshot(roomId: string, label: string) {
  return request<Snapshot>(`/api/rooms/${roomId}/snapshots`, {
    method: "POST",
    body: JSON.stringify({ label })
  });
}

export async function restoreSnapshot(roomId: string, snapId: string) {
  return request<Room>(`/api/rooms/${roomId}/snapshots/${snapId}/restore`, {
    method: "POST"
  });
}

export async function importCanvas(
  roomId: string,
  mode: "replace" | "merge",
  nodes: CanvasNode[],
  edges: CanvasEdge[]
) {
  return request<Room>(`/api/rooms/${roomId}/import`, {
    method: "POST",
    body: JSON.stringify({ mode, nodes, edges })
  });
}
