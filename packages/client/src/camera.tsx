import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { prefersReducedMotion as reducedMotion, shortcutsEnabled } from "./prefs.js";

/**
 * The phone board's camera (docs/milestones.md, M7 step 5). The board scrolls natively inside
 * its wrapper; zoom changes the board's width (1 = fit the wrapper's width), keeping the point
 * under your fingers still.
 *
 * - Follows you on purpose, never on a timer: on load, when your turn starts, when your token
 *   moves, and when a card closes (`followKey` changes). Other players' turns don't move it.
 * - Pinch (or ctrl+wheel / trackpad pinch) zooms, between the whole map and 2.5x.
 * - Double-tap empty board, or the ⤢ button, toggles between the whole map and following you.
 * - ◎ shows once your token is off screen. Keys while focus is on the board: M centres, + / −
 *   zoom, 0 resets.
 * - With reduced motion, centring jumps instead of sliding.
 */
const MAX_ZOOM = 2.5;
const STEP = 1.25;

/** After a zoom: keep a focal point still, or centre on you. */
type Pending = { rx: number; ry: number; fx: number; fy: number } | "centre";

export interface Camera {
  zoom: number;
  minZoom: number;
  overview: boolean;
  away: boolean;
  boardStyle: { width: string; maxWidth: string } | undefined;
  zoomBy: (factor: number) => void;
  toggleOverview: () => void;
  centreOnMe: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}


export function useCamera(opts: {
  wrapRef: RefObject<HTMLElement | null>;
  enabled: boolean;
  /** The viewer's node (a data-node id), or null when they have none on the board. */
  me: string | null | undefined;
  /** Changes whenever the camera should come back to you. */
  followKey: string;
  /** Board width / height (from the layout). */
  aspect: number;
}): Camera {
  const { wrapRef, enabled, me, followKey, aspect } = opts;
  const [zoom, setZoom] = useState(1);
  const [minZoom, setMinZoom] = useState(0.5);
  const [away, setAway] = useState(false);
  const pending = useRef<Pending | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const minRef = useRef(minZoom);
  minRef.current = minZoom;
  const meRef = useRef(me);
  meRef.current = me;

  const clamp = (z: number) => Math.min(MAX_ZOOM, Math.max(minRef.current, z));

  /** Zoom to `z`, keeping the point (fx, fy) in the wrapper (client px) where it is. */
  const zoomAt = useCallback((z: number, fx?: number, fy?: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const next = clamp(z);
    if (Math.abs(next - zoomRef.current) < 0.001) return;
    const x = fx ?? wrap.clientWidth / 2, y = fy ?? wrap.clientHeight / 2;
    pending.current = {
      rx: (wrap.scrollLeft + x) / Math.max(1, wrap.scrollWidth),
      ry: (wrap.scrollTop + y) / Math.max(1, wrap.scrollHeight),
      fx: x, fy: y,
    };
    setZoom(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wrapRef]);

  const centreOn = useCallback((node: string | null | undefined, smooth = true) => {
    const wrap = wrapRef.current;
    if (!wrap || !node) return;
    const el = wrap.querySelector(`[data-node="${CSS.escape(node)}"]`);
    if (!el) return;
    const w = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
    wrap.scrollTo({
      left: wrap.scrollLeft + r.left + r.width / 2 - (w.left + w.width / 2),
      top: wrap.scrollTop + r.top + r.height / 2 - (w.top + w.height / 2),
      behavior: smooth && !reducedMotion() ? "smooth" : "auto",
    });
  }, [wrapRef]);

  /** Zoom to `z` and then centre on you. */
  const zoomTo = useCallback((z: number, _centre: "centre") => {
    const next = clamp(z);
    if (Math.abs(next - zoomRef.current) < 0.001) return centreOn(meRef.current);
    pending.current = "centre";
    setZoom(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [centreOn]);

  // After the board resizes, scroll so the focal point stays put (or centre on you).
  useLayoutEffect(() => {
    const wrap = wrapRef.current, p = pending.current;
    if (!wrap || !p) return;
    pending.current = null;
    if (p === "centre") return centreOn(meRef.current, false);
    wrap.scrollLeft = p.rx * wrap.scrollWidth - p.fx;
    wrap.scrollTop = p.ry * wrap.scrollHeight - p.fy;
  }, [zoom, wrapRef, centreOn]);

  // The whole-map zoom depends on the wrapper's shape; recompute on rotation and resizes.
  useEffect(() => {
    if (!enabled) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      if (!wrap.clientWidth || !wrap.clientHeight) return;
      const fit = Math.min(1, (wrap.clientHeight * aspect) / wrap.clientWidth);
      setMinZoom(fit);
      setZoom((z) => Math.max(fit, z));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [enabled, wrapRef, aspect]);

  // Follow: only when followKey changes (load, your turn, your move, a card closing).
  useEffect(() => {
    if (enabled) centreOn(meRef.current);
  }, [enabled, followKey, centreOn]);

  // Is your token on screen? (Shows ◎ when it isn't.)
  useEffect(() => {
    if (!enabled) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    const check = () => {
      const el = me ? wrap.querySelector(`[data-node="${CSS.escape(me)}"]`) : null;
      if (!el) return setAway(false);
      const w = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      setAway(cx < w.left || cx > w.right || cy < w.top || cy > w.bottom);
    };
    const onScroll = () => check();
    check();
    wrap.addEventListener("scroll", onScroll, { passive: true });
    return () => wrap.removeEventListener("scroll", onScroll);
  }, [enabled, wrapRef, me, zoom, followKey]);

  const overview = zoom <= minZoom + 0.01;

  const toggleOverview = useCallback((fx?: number, fy?: number) => {
    if (zoomRef.current > minRef.current + 0.01) zoomAt(minRef.current, fx, fy);
    else zoomTo(1, "centre");
  }, [zoomAt, zoomTo]);

  // Gestures: pinch, ctrl+wheel, double-tap / double-click on empty board.
  useEffect(() => {
    if (!enabled) return;
    const wrap = wrapRef.current;
    if (!wrap) return;
    let pinch: { dist: number; zoom: number } | null = null;
    let lastTap: { t: number; x: number; y: number } | null = null;
    let moved = false;
    const local = (x: number, y: number) => {
      const r = wrap.getBoundingClientRect();
      return [x - r.left, y - r.top] as const;
    };
    const dist = (t: TouchList) => Math.hypot(t[0]!.clientX - t[1]!.clientX, t[0]!.clientY - t[1]!.clientY);
    const onBoardThing = (target: EventTarget | null) =>
      target instanceof Element && !!target.closest("[data-focus], .clickable, button");

    const onTouchStart = (e: TouchEvent) => {
      moved = false;
      if (e.touches.length === 2) pinch = { dist: dist(e.touches), zoom: zoomRef.current };
    };
    const onTouchMove = (e: TouchEvent) => {
      moved = true;
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const [fx, fy] = local((e.touches[0]!.clientX + e.touches[1]!.clientX) / 2, (e.touches[0]!.clientY + e.touches[1]!.clientY) / 2);
      zoomAt(pinch.zoom * (dist(e.touches) / pinch.dist), fx, fy);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null;
      if (e.touches.length > 0 || moved || e.changedTouches.length !== 1) return;
      const t = e.changedTouches[0]!;
      const now = performance.now();
      if (lastTap && now - lastTap.t < 320 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30 && !onBoardThing(e.target)) {
        e.preventDefault();
        lastTap = null;
        const [fx, fy] = local(t.clientX, t.clientY);
        toggleOverview(fx, fy);
      } else lastTap = { t: now, x: t.clientX, y: t.clientY };
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const [fx, fy] = local(e.clientX, e.clientY);
      zoomAt(zoomRef.current * Math.exp(-e.deltaY * 0.01), fx, fy);
    };
    const onDblClick = (e: MouseEvent) => {
      if (onBoardThing(e.target)) return;
      const [fx, fy] = local(e.clientX, e.clientY);
      toggleOverview(fx, fy);
    };
    wrap.addEventListener("touchstart", onTouchStart, { passive: true });
    wrap.addEventListener("touchmove", onTouchMove, { passive: false });
    wrap.addEventListener("touchend", onTouchEnd, { passive: false });
    wrap.addEventListener("wheel", onWheel, { passive: false });
    wrap.addEventListener("dblclick", onDblClick);
    return () => {
      wrap.removeEventListener("touchstart", onTouchStart);
      wrap.removeEventListener("touchmove", onTouchMove);
      wrap.removeEventListener("touchend", onTouchEnd);
      wrap.removeEventListener("wheel", onWheel);
      wrap.removeEventListener("dblclick", onDblClick);
    };
  }, [enabled, wrapRef, zoomAt, toggleOverview]);

  const centreOnMe = useCallback(() => centreOn(me), [centreOn, me]);

  const onKeyDown = useCallback((e: KeyboardEvent) => {
    if (!enabled || !shortcutsEnabled() || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.closest("input, select, textarea")) return;
    if (e.key === "m" || e.key === "M") centreOn(me);
    else if (e.key === "+" || e.key === "=") zoomAt(zoomRef.current * STEP);
    else if (e.key === "-" || e.key === "_") zoomAt(zoomRef.current / STEP);
    else if (e.key === "0") zoomTo(1, "centre");
    else return;
    e.preventDefault();
  }, [enabled, centreOn, zoomAt, zoomTo, me]);

  return {
    zoom,
    minZoom,
    overview,
    away: enabled && away,
    boardStyle: enabled ? { width: `${zoom * 100}%`, maxWidth: "none" } : undefined,
    zoomBy: (f: number) => zoomAt(zoomRef.current * f),
    toggleOverview: () => toggleOverview(),
    centreOnMe,
    onKeyDown,
  };
}

/** The camera's buttons, over the bottom-right corner of the board. */
export function CameraControls({ cam }: { cam: Camera }) {
  return (
    <div className="camera-controls" role="toolbar" aria-label="Board view">
      {cam.away && <button onClick={cam.centreOnMe} aria-label="Centre on me (M)" title="Centre on me (M)">◎</button>}
      <button onClick={cam.toggleOverview} aria-pressed={cam.overview} aria-label="Whole map" title={cam.overview ? "Back to my token" : "Show the whole map"}>⤢</button>
      <button onClick={() => cam.zoomBy(STEP)} disabled={cam.zoom >= MAX_ZOOM - 0.001} aria-label="Zoom in (+)" title="Zoom in (+)">+</button>
      <button onClick={() => cam.zoomBy(1 / STEP)} disabled={cam.overview} aria-label="Zoom out (−)" title="Zoom out (−)">−</button>
    </div>
  );
}
