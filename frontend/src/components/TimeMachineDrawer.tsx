"use client";

import React, { useState } from "react";
import { History, Plus, RotateCcw, X } from "lucide-react";
import { createSnapshot, restoreSnapshot } from "@/lib/api";
import type { Role, Room } from "@/lib/types";

export function TimeMachineDrawer({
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
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const canEdit = role === "owner" || role === "editor";

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setBusy(true);
    try {
      const snap = await createSnapshot(room.id, label);
      onRoomUpdated({
        ...room,
        snapshots: [snap, ...(room.snapshots || [])]
      });
      setLabel("");
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (snapId: string) => {
    if (!canEdit) return;
    setBusy(true);
    try {
      const updated = await restoreSnapshot(room.id, snapId);
      onRoomUpdated(updated);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed right-4 top-20 bottom-20 w-80 z-40 apple-glass rounded-3xl flex flex-col overflow-hidden">
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-black/8 dark:border-white/10">
        <div className="flex items-center gap-2">
          <History className="w-4 h-4 text-[#007AFF]" />
          <span className="text-sm font-semibold">Time Machine</span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-full hover:bg-black/8 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {canEdit && (
        <form
          onSubmit={handleCreate}
          className="p-4 border-b border-black/8 dark:border-white/10 flex gap-2"
        >
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Название снимка..."
            className="flex-1 px-3 py-1.5 rounded-xl bg-black/5 dark:bg-white/10 text-xs outline-none"
          />
          <button
            disabled={busy}
            className="px-3 py-1.5 rounded-xl bg-[#007AFF] text-white text-xs font-medium flex items-center gap-1 hover:brightness-110 disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Снимок
          </button>
        </form>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {(room.snapshots || []).length === 0 ? (
          <div className="text-xs text-[var(--text-secondary)] text-center py-8">
            Снимков пока нет. Сохраняйте контрольные точки перед крупными правками.
          </div>
        ) : (
          room.snapshots.map((s) => (
            <div
              key={s.id}
              className="p-3 rounded-2xl bg-black/[0.03] dark:bg-white/[0.04] border border-black/5 dark:border-white/5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold truncate">{s.label}</span>
                {canEdit && (
                  <button
                    disabled={busy}
                    onClick={() => handleRestore(s.id)}
                    className="text-[11px] px-2 py-0.5 rounded-lg bg-[#007AFF]/10 text-[#007AFF] hover:bg-[#007AFF]/20 flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Откатить
                  </button>
                )}
              </div>
              <div className="text-[11px] text-[var(--text-secondary)]">
                {s.author} · {s.nodes?.length || 0} узлов
              </div>
              <div className="text-[10px] text-[var(--text-secondary)]">
                {new Date(s.createdAt).toLocaleString("ru-RU")}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
