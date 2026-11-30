"use client";
import { useSyncExternalStore } from "react";
import type { AssistantTurn } from "@/services/assistant.service";

export type Turn = AssistantTurn & { note?: string };
export type Thread = { turns: Turn[]; pending: boolean; failure: string };

/**
 * Lịch sử trợ lý giữ trong bộ nhớ của tab (không lưu localStorage/sessionStorage): còn nguyên khi chuyển trang,
 * mất khi tải lại trang. Mỗi cuộc hội thoại gắn với "người dùng:vai trò:nhà trọ"; đổi người dùng thì xóa hết
 * để tài khoản sau không thấy hội thoại của tài khoản trước trên cùng máy.
 */
type State = {
  user: string | null;
  open: boolean;
  threads: Record<string, Thread>;
};

const EMPTY: Thread = { turns: [], pending: false, failure: "" };
const MAX_TURNS = 40;
let state: State = { user: null, open: false, threads: {} };
const listeners = new Set<() => void>();

function emit(next: State) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Gọi khi biết người dùng hiện tại; khác người trước thì xóa toàn bộ hội thoại. */
export function bindAssistantUser(user: string | null) {
  if (state.user !== user) emit({ user, open: false, threads: {} });
}

export function updateThread(key: string, change: (thread: Thread) => Thread) {
  const next = change(state.threads[key] ?? EMPTY);
  emit({
    ...state,
    threads: {
      ...state.threads,
      [key]: { ...next, turns: next.turns.slice(-MAX_TURNS) },
    },
  });
}

export function setAssistantOpen(open: boolean) {
  if (state.open !== open) emit({ ...state, open });
}

export function useAssistantThread(key: string): Thread {
  return useSyncExternalStore(
    subscribe,
    () => state.threads[key] ?? EMPTY,
    () => EMPTY,
  );
}

export function useAssistantOpen(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => state.open,
    () => false,
  );
}
