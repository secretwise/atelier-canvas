"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Lock, Sparkles } from "lucide-react";
import { CanvasBoard } from "@/components/CanvasBoard";
import {
  fetchMe,
  getRoomAccess,
  getToken,
  guestAuth,
  joinRoom
} from "@/lib/api";
import type { Role, Room, User } from "@/lib/types";

export default function RoomPage() {
  const params = useParams<{ roomId: string }>();
  const roomId = params.roomId;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<{
    id: string;
    title: string;
    hasPassword: boolean;
    allowGuests: boolean;
  } | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [guestName, setGuestName] = useState("");
  const [password, setPassword] = useState("");
  const [joined, setJoined] = useState<{ room: Room; role: Role } | null>(null);

  useEffect(() => {
    const boot = async () => {
      try {
        const access = await getRoomAccess(roomId);
        setMeta(access);
        if (getToken()) {
          try {
            const me = await fetchMe();
            setUser(me);
            if (!access.hasPassword) {
              const res = await joinRoom(roomId);
              setJoined(res);
            }
          } catch {
          }
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    };
    boot();
  }, [roomId]);

  const handleEnter = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      let currentUser = user;
      if (!currentUser) {
        const res = await guestAuth(guestName);
        currentUser = res.user;
        setUser(res.user);
      }
      const res = await joinRoom(roomId, password);
      setJoined(res);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-secondary)]">
        Загрузка холста...
      </div>
    );
  }

  if (error && !meta) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="apple-glass rounded-3xl p-8 max-w-sm text-center space-y-2">
          <div className="text-base font-semibold">Комната недоступна</div>
          <div className="text-xs text-[var(--text-secondary)]">{error}</div>
        </div>
      </div>
    );
  }

  if (joined && user) {
    return (
      <CanvasBoard
        initialRoom={joined.room}
        initialRole={joined.role}
        currentUser={user}
      />
    );
  }

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-canvas)]">
      <form
        onSubmit={handleEnter}
        className="apple-glass w-full max-w-sm rounded-3xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2 text-xs font-medium text-[#007AFF]">
          {meta?.hasPassword ? (
            <Lock className="w-4 h-4" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          <span>Atelier Canvas</span>
        </div>

        <h1 className="text-xl font-semibold tracking-tight">
          {meta?.title || "Вход в комнату"}
        </h1>

        {!user && (
          <input
            required
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            placeholder="Ваше имя для курсора"
            className="w-full px-4 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none"
          />
        )}

        {meta?.hasPassword && (
          <input
            required
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Пароль комнаты"
            className="w-full px-4 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none"
          />
        )}

        {error && <div className="text-xs text-red-500">{error}</div>}

        <button className="w-full py-2.5 rounded-2xl bg-[#007AFF] text-white text-sm font-medium hover:brightness-110 transition">
          Войти на холст
        </button>
      </form>
    </main>
  );
}
