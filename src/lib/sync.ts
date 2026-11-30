"use client";

import { useEffect, useState } from "react";
import { useStore, type SyncRecord } from "./store";

export interface Integrations { sync: boolean; stt: boolean; sttProvider?: "gemini" | "sarvam" | null; tts?: boolean; whatsapp: boolean; payments: boolean }
let integrations: Promise<Integrations> | null = null;
const OFF: Integrations = { sync: false, stt: false, whatsapp: false, payments: false };

export function fetchIntegrations() {
  integrations ??= fetch("/api/status").then((r) => (r.ok ? r.json() : OFF)).catch(() => OFF);
  return integrations;
}

export function useIntegrations() {
  const [i, setI] = useState<Integrations>(OFF);
  useEffect(() => { fetchIntegrations().then(setI); }, []);
  return i;
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);
  return online;
}

/** Records changed locally since the last successful push. */
export function pendingRecords(): SyncRecord[] {
  const s = useStore.getState();
  const since = s.sync.lastPushAt;
  const pick = <T extends { id: string; updatedAt?: number }>(kind: string, list: T[]) =>
    list.filter((x) => since == null || (x.updatedAt ?? 0) > since).map((x) => ({ kind, id: x.id, data: x, updatedAt: x.updatedAt ?? 1 }));
  return [
    ...pick("product", s.products),
    ...pick("retailer", s.retailers),
    ...pick("order", s.orders),
    ...pick("payment", s.payments),
    ...pick("visit", s.visits),
    ...pick("user", s.users),
    ...s.learned.filter((l) => since == null || Math.max(l.at, l.reviewedAt ?? 0) > since).map((l) => ({ kind: "alias", id: `${l.kind}:${l.phrase}`, data: l, updatedAt: Math.max(l.at, l.reviewedAt ?? 0) })),
    ...s.rates.filter((r) => since == null || Math.max(r.at, r.reviewedAt ?? 0) > since).map((r) => ({ kind: "rate", id: r.id, data: r, updatedAt: Math.max(r.at, r.reviewedAt ?? 0) })),
    // append-only logs: stock moves and audit events
    ...s.stockMoves.filter((m) => since == null || m.at > since).map((m) => ({ kind: "move", id: m.id, data: m, updatedAt: m.at })),
    ...s.events.filter((e) => since == null || e.at > since).map((e) => ({ kind: "event", id: e.id, data: e, updatedAt: e.at })),
    ...(since == null ? [{ kind: "distributor", id: "main", data: s.distributor, updatedAt: Date.now() }] : []),
  ];
}

export async function syncNow(): Promise<{ ok: boolean; pushed?: number; pulled?: number; error?: string }> {
  const s = useStore.getState();
  if (!s.workspace) return { ok: false, error: "no workspace" };
  if (s.sync.busy) return { ok: false, error: "busy" };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { ok: false, error: "offline" };
  s.setSync({ busy: true });
  const startedAt = Date.now();
  try {
    const push = pendingRecords();
    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspaceId: s.workspace.id, secret: s.workspace.secret, push, since: s.sync.lastPullAt }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
    useStore.getState().applyRemote(json.records as SyncRecord[]);
    // anything edited while the request was in flight stays pending
    useStore.getState().setSync({ busy: false, lastPushAt: startedAt, lastPullAt: json.serverTime, lastError: null });
    return { ok: true, pushed: push.length, pulled: json.records.length };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    useStore.getState().setSync({ busy: false, lastError: msg });
    return { ok: false, error: msg };
  }
}

/** Background sync: on reconnect, every 30 s, and shortly after local edits. */
export function useSyncDaemon() {
  const ws = useStore((s) => s.workspace);
  useEffect(() => {
    if (!ws) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const soon = () => { if (timer) clearTimeout(timer); timer = setTimeout(syncNow, 3000); };
    syncNow();
    const iv = setInterval(syncNow, 30_000);
    window.addEventListener("online", soon);
    const unsub = useStore.subscribe((st, prev) => {
      if (st.orders !== prev.orders || st.payments !== prev.payments || st.visits !== prev.visits || st.products !== prev.products || st.retailers !== prev.retailers) soon();
    });
    return () => { clearInterval(iv); window.removeEventListener("online", soon); unsub(); if (timer) clearTimeout(timer); };
  }, [ws]);
}

export async function createWorkspace(name: string) {
  const res = await fetch("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error ?? "failed");
  return json as { id: string; secret: string };
}

/** Join code shared with teammates (QR / WhatsApp): "<id>.<secret>" */
export const joinCode = (w: { id: string; secret: string }) => `${w.id}.${w.secret}`;
export function parseJoinCode(code: string) {
  const [id, ...rest] = code.trim().split(".");
  const secret = rest.join(".");
  return id?.startsWith("ws_") && secret ? { id, secret } : null;
}
