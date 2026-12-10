"use client";

import React, { useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Lock,
  Shield,
  Trash2,
  Upload,
  Users,
  X
} from "lucide-react";
import {
  API_BASE,
  importCanvas,
  updateMemberRole,
  updateRoomSettings
} from "@/lib/api";
import type { CanvasEdge, CanvasNode, Role, Room } from "@/lib/types";

export function ShareModal({
  room,
  role,
  onClose,
  onRoomUpdated
}: {
  room: Room;
  role: Role;
  onClose: () => void;
  onRoomUpdated: (room: Room) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState("");
  const [defaultRole, setDefaultRole] = useState<Role>(room.settings.defaultRole);
  const [allowGuests, setAllowGuests] = useState(room.settings.allowGuests);
  const [ttlHours, setTtlHours] = useState<number>(0);
  const [maxUses, setMaxUses] = useState<number>(room.settings.maxUses || 0);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<"merge" | "replace">("merge");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const isOwner = role === "owner";
  const canEdit = role === "owner" || role === "editor";
  const shareUrl =
    typeof window !== "undefined" ? `${window.location.origin}/c/${room.id}` : "";

  const copyLink = async () => {
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const saveSettings = async (clearPassword = false) => {
    setSaving(true);
    setStatus(null);
    try {
      const updated = await updateRoomSettings(room.id, {
        password: password || undefined,
        clearPassword,
        defaultRole,
        allowGuests,
        ttlHours: ttlHours > 0 ? ttlHours : undefined,
        maxUses
      });
      setPassword("");
      onRoomUpdated(updated);
      setStatus("Настройки ссылки сохранены");
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const changeRole = async (userId: string, nextRole: Role, remove = false) => {
    try {
      const members = (await updateMemberRole(
        room.id,
        userId,
        nextRole,
        remove
      )) as Room["members"];
      onRoomUpdated({ ...room, members });
    } catch (e) {
      setStatus((e as Error).message);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as {
        nodes?: CanvasNode[];
        edges?: CanvasEdge[];
      };
      if (!Array.isArray(parsed.nodes)) {
        throw new Error("Файл не содержит массив nodes");
      }
      const updated = await importCanvas(
        room.id,
        importMode,
        parsed.nodes,
        parsed.edges || []
      );
      onRoomUpdated(updated);
      setStatus(`Импортировано: ${parsed.nodes.length} узлов`);
    } catch (err) {
      setStatus((err as Error).message);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const membersList = Object.values(room.members || {});

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-md p-4">
      <div className="apple-glass w-full max-w-xl rounded-3xl overflow-hidden flex flex-col max-h-[88vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#007AFF]" />
            <h2 className="text-[15px] font-semibold">Доступ, права и перенос</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-black/8 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto text-sm">
          <div className="space-y-2">
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Ссылка на комнату
            </label>
            <div className="flex gap-2">
              <input
                readOnly
                value={shareUrl}
                className="flex-1 px-3 py-2 rounded-xl bg-black/5 dark:bg-white/10 text-xs outline-none"
              />
              <button
                onClick={copyLink}
                className="px-3.5 py-2 rounded-xl bg-[#007AFF] text-white text-xs font-medium flex items-center gap-1.5 hover:brightness-110 transition"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Скопировано" : "Копировать"}
              </button>
            </div>
          </div>

          {isOwner && (
            <div className="p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#007AFF]" />
                  Защита ссылки и лимиты
                </span>
                {room.settings.hasPassword && (
                  <button
                    onClick={() => saveSettings(true)}
                    className="text-[11px] text-red-500 hover:underline"
                  >
                    Снять пароль
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    {room.settings.hasPassword ? "Новый пароль" : "Задать пароль"}
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-black/30 border border-black/10 dark:border-white/10 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    Роль по ссылке
                  </label>
                  <select
                    value={defaultRole}
                    onChange={(e) => setDefaultRole(e.target.value as Role)}
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-black/30 border border-black/10 dark:border-white/10 text-xs outline-none"
                  >
                    <option value="editor">Editor (редактор)</option>
                    <option value="commenter">Commenter (комментарии)</option>
                    <option value="viewer">Viewer (только просмотр)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    Срок жизни ссылки
                  </label>
                  <select
                    value={ttlHours}
                    onChange={(e) => setTtlHours(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-black/30 border border-black/10 dark:border-white/10 text-xs outline-none"
                  >
                    <option value={0}>Бессрочно</option>
                    <option value={1}>1 час</option>
                    <option value={24}>24 часа</option>
                    <option value={168}>7 дней</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[var(--text-secondary)] mb-1">
                    Лимит входов (0 = без лимита)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={maxUses}
                    onChange={(e) => setMaxUses(Number(e.target.value))}
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-black/30 border border-black/10 dark:border-white/10 text-xs outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowGuests}
                    onChange={(e) => setAllowGuests(e.target.checked)}
                    className="rounded accent-[#007AFF]"
                  />
                  Разрешить вход гостям без регистрации
                </label>
                <button
                  disabled={saving}
                  onClick={() => saveSettings(false)}
                  className="px-3.5 py-1.5 rounded-xl bg-[#007AFF] text-white text-xs font-medium hover:brightness-110 disabled:opacity-50"
                >
                  {saving ? "Сохранение..." : "Применить"}
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Users className="w-3.5 h-3.5 text-[#007AFF]" />
              Участники и права ({membersList.length})
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
              {membersList.map((m) => (
                <div
                  key={m.userId}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.04]"
                >
                  <div>
                    <div className="text-xs font-medium">{m.name}</div>
                    {m.email && (
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {m.email}
                      </div>
                    )}
                  </div>
                  {isOwner && m.userId !== room.ownerId ? (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={m.role}
                        onChange={(e) => changeRole(m.userId, e.target.value as Role)}
                        className="px-2 py-1 rounded-lg bg-white dark:bg-black/30 border border-black/10 dark:border-white/10 text-[11px]"
                      >
                        <option value="editor">Editor</option>
                        <option value="commenter">Commenter</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        onClick={() => changeRole(m.userId, m.role, true)}
                        className="p-1 text-red-500 hover:bg-red-500/10 rounded-lg"
                        title="Удалить"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-black/5 dark:bg-white/10 capitalize">
                      {m.role}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/10 space-y-3">
            <div className="text-xs font-semibold">
              Портирование и файлы (Obsidian .canvas / Atelier)
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`${API_BASE}/api/rooms/${room.id}/export?format=obsidian`}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5"
              >
                <Download className="w-3.5 h-3.5 text-[#AF52DE]" />
                Obsidian (.canvas)
              </a>
              <a
                href={`${API_BASE}/api/rooms/${room.id}/export?format=atelier`}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5"
              >
                <Download className="w-3.5 h-3.5 text-[#007AFF]" />
                Atelier (.json)
              </a>
              <a
                href={`${API_BASE}/api/rooms/${room.id}/export?format=html`}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5"
              >
                <Download className="w-3.5 h-3.5 text-[#34C759]" />
                Сайт (.html)
              </a>
              <a
                href={`${API_BASE}/api/rooms/${room.id}/export?format=svg`}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 border border-black/10 dark:border-white/10 text-xs font-medium flex items-center gap-1.5 hover:bg-black/5"
              >
                <Download className="w-3.5 h-3.5 text-[#FF9500]" />
                Вектор (.svg)
              </a>
            </div>
            {!room.settings.hasPassword && typeof window !== "undefined" && (
              <div className="space-y-1">
                <div className="text-[11px] text-[var(--text-secondary)]">
                  Встроить на любой сайт (iframe):
                </div>
                <input
                  readOnly
                  onClick={(e) => (e.target as HTMLInputElement).select()}
                  value={`<iframe src="${window.location.origin}/embed/${room.id}" width="100%" height="560" style="border:0;border-radius:16px"></iframe>`}
                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-black/30 border border-black/10 dark:border-white/10 text-[11px] font-mono outline-none"
                />
              </div>
            )}
            {canEdit && (
              <div className="flex items-center gap-2 pt-1">
                <select
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value as "merge" | "replace")}
                  className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-black/30 border border-black/10 dark:border-white/10 text-xs"
                >
                  <option value="merge">Добавить на холст</option>
                  <option value="replace">Заменить холст</option>
                </select>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".canvas,.json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  onClick={() => fileRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-black text-white dark:bg-white dark:text-black text-xs font-medium flex items-center gap-1.5 hover:opacity-90"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Импортировать файл
                </button>
              </div>
            )}
          </div>

          {status && (
            <div className="text-xs text-center text-[#007AFF] font-medium">
              {status}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
