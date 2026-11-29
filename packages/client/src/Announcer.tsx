import { useEffect, useRef, useState } from "react";
import type { PlayerView } from "@firetop/engine";

/**
 * What a screen reader should hear as the game moves on: new log lines (yours, and other
 * players' moves) and "Your turn" when play comes back to you. Nothing is read for the log
 * that was already there when the page opened, or when the viewer changes (hot-seat).
 */
export function announcement(before: PlayerView | null, after: PlayerView): string | null {
  if (!before || before.viewerId !== after.viewerId || after.log.length < before.log.length) return null;
  const lines = after.log.slice(before.log.length).map((e) => e.text);
  const mine = after.viewerId !== null && after.phase !== "finished" && after.currentPlayerId === after.viewerId;
  const wasMine = before.currentPlayerId === before.viewerId && before.phase !== "finished";
  if (mine && !wasMine) lines.push("Your turn.");
  return lines.length ? lines.join(" ") : null;
}

/** A visually hidden polite live region that reads out what changed in the view. */
export function Announcer({ view }: { view: PlayerView }) {
  const prev = useRef<PlayerView | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const text = announcement(prev.current, view);
    prev.current = view;
    if (!text) return;
    // Clear first so the same words twice in a row are still read. The timer outlives
    // re-renders that bring no news; only newer news or unmounting replaces it.
    setMessage("");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessage(text), 50);
  }, [view]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">{message}</div>;
}
