"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Lock,
  LogOut,
  Moon,
  Plus,
  Sparkles,
  Sun,
  UserCheck
} from "lucide-react";
import {
  clearToken,
  createRoom,
  fetchMe,
  getToken,
  guestAuth,
  listRooms,
  login,
  register
} from "@/lib/api";
import type { Role, User } from "@/lib/types";

export default function HomePage() {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register" | "guest">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [rooms, setRooms] = useState<
    Array<{
      id: string;
      title: string;
      hasPassword: boolean;
      nodeCount: number;
      updatedAt: string;
      role: Role;
    }>
  >([]);

  const [newTitle, setNewTitle] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<Role>("editor");
  const [creating, setCreating] = useState(false);
  const [dark, setDark] = useState(() => {
    if (typeof window === "undefined") return true;
    const saved = localStorage.getItem("atelier_theme");
    return saved ? saved === "dark" : true;
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.setItem("atelier_theme", dark ? "dark" : "light");
  }, [dark]);

  const loadSession = async () => {
    if (!getToken()) return;
    try {
      const me = await fetchMe();
      setUser(me);
      const r = await listRooms();
      setRooms(r || []);
    } catch {
      clearToken();
    }
  };

  useEffect(() => {
    loadSession();
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      const res =
        authMode === "register"
          ? await register(name, email, password)
          : authMode === "login"
          ? await login(email, password)
          : await guestAuth(name);
      setUser(res.user);
      const r = await listRooms();
      setRooms(r || []);
    } catch (err) {
      setAuthError((err as Error).message);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const rm = await createRoom({
        title: newTitle || "Новый холст",
        password: newPassword || undefined,
        defaultRole: newRole,
        allowGuests: true
      });
      router.push(`/c/${rm.id}`);
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 py-12 bg-[var(--bg-canvas)] relative">
      <button
        onClick={() => setDark((d) => !d)}
        className="fixed top-5 right-5 apple-glass p-2.5 rounded-full hover:scale-105 transition"
        title="Сменить тему"
      >
        {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
      <div className="w-full max-w-4xl space-y-8">
        <header className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full apple-glass text-xs font-medium">
            <Sparkles className="w-3.5 h-3.5 text-[#007AFF]" />
            Atelier Canvas · Go + Next.js
          </div>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight">
            Пространство для совместных идей
          </h1>
          <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-xl mx-auto">
            Живые курсоры, визуализации как в Obsidian, гибкие права доступа и
            переносимость в формате <code className="text-xs">.canvas</code>.
          </p>
        </header>

        {!user ? (
          <div className="max-w-md mx-auto apple-glass rounded-3xl p-6 space-y-5">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-black/5 dark:bg-white/10 text-xs font-medium">
              {(["register", "login", "guest"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setAuthMode(m)}
                  className={`py-1.5 rounded-full transition ${
                    authMode === m ? "bg-white dark:bg-white/15 shadow-sm" : ""
                  }`}
                >
                  {m === "register" ? "Регистрация" : m === "login" ? "Вход" : "Гость"}
                </button>
              ))}
            </div>

            <form onSubmit={handleAuth} className="space-y-3">
              {authMode !== "login" && (
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ваше имя"
                  className="w-full px-4 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none focus:ring-2 focus:ring-[#007AFF]/40"
                />
              )}
              {authMode !== "guest" && (
                <>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email"
                    className="w-full px-4 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none focus:ring-2 focus:ring-[#007AFF]/40"
                  />
                  <input
                    required
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Пароль (от 4 символов)"
                    className="w-full px-4 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none focus:ring-2 focus:ring-[#007AFF]/40"
                  />
                </>
              )}
              {authError && (
                <div className="text-xs text-red-500 text-center">{authError}</div>
              )}
              <button className="w-full py-2.5 rounded-2xl bg-[#007AFF] text-white text-sm font-medium hover:brightness-110 transition">
                Продолжить
              </button>
            </form>
          </div>
        ) : (
          <div className="grid md:grid-cols-5 gap-6">
            <div className="md:col-span-2 apple-glass rounded-3xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#34C759]" />
                  <span className="text-sm font-semibold">{user.name}</span>
                </div>
                <button
                  onClick={() => {
                    clearToken();
                    setUser(null);
                    setRooms([]);
                  }}
                  className="p-1.5 rounded-full hover:bg-black/8 dark:hover:bg-white/10 text-[var(--text-secondary)]"
                  title="Выйти"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleCreateRoom} className="space-y-3 pt-2">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Создать новый холст
                </div>
                <input
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Название комнаты"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none"
                />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Пароль на ссылку (необязательно)"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as Role)}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-black/5 dark:bg-white/10 text-sm outline-none"
                >
                  <option value="editor">По ссылке: Редактор</option>
                  <option value="commenter">По ссылке: Комментатор</option>
                  <option value="viewer">По ссылке: Просмотр</option>
                </select>
                <button
                  disabled={creating}
                  className="w-full py-2.5 rounded-2xl bg-[#007AFF] text-white text-sm font-medium flex items-center justify-center gap-1.5 hover:brightness-110 transition"
                >
                  <Plus className="w-4 h-4" />
                  {creating ? "Создаём..." : "Создать и открыть"}
                </button>
              </form>
            </div>

            <div className="md:col-span-3 apple-glass rounded-3xl p-6 space-y-4">
              <h2 className="text-sm font-semibold">Ваши холсты ({rooms.length})</h2>
              {rooms.length === 0 ? (
                <div className="text-xs text-[var(--text-secondary)] py-12 text-center">
                  Пока нет комнат. Создайте первую слева или перейдите по ссылке.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {rooms.map((rm) => (
                    <button
                      key={rm.id}
                      onClick={() => router.push(`/c/${rm.id}`)}
                      className="w-full text-left p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition flex items-center justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold flex items-center gap-2">
                          {rm.title}
                          {rm.hasPassword && (
                            <Lock className="w-3.5 h-3.5 text-[#FF9500]" />
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {rm.nodeCount} узлов · роль: {rm.role}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[var(--text-secondary)]" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
