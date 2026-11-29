import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { Action, ItemId, PlayerView } from "@firetop/engine";
import { IconSvg } from "./art/icons.js";
import { ITEM_TEXT } from "./Cards.js";
import { itemEffect, keyRingText, packEntries, scrollRooms, slotLabel, viewer, type PackEntry } from "./packItems.js";
import "./pack.css";

/** Your items and keys, what each does, and how to use them. */
export function Pack({ view, onAction }: { view: PlayerView; onAction: ((a: Action) => void) | null }) {
  const headingId = useId();
  const detailsId = useId();
  const me = viewer(view);
  const entries = packEntries(view, onAction !== null);
  const [picked, setPicked] = useState<ItemId | null>(null);
  const selected = entries.find((e) => e.item === picked) ?? entries[0] ?? null;
  const slots = useRef<(HTMLButtonElement | null)[]>([]);

  const onGridKey = (ev: KeyboardEvent<HTMLDivElement>) => {
    const i = slots.current.findIndex((b) => b === document.activeElement);
    if (i < 0) return;
    const n = entries.length;
    const next = ev.key === "ArrowRight" || ev.key === "ArrowDown" ? (i + 1) % n
      : ev.key === "ArrowLeft" || ev.key === "ArrowUp" ? (i - 1 + n) % n
      : ev.key === "Home" ? 0
      : ev.key === "End" ? n - 1
      : -1;
    if (next < 0) return;
    ev.preventDefault();
    slots.current[next]?.focus();
  };

  return (
    <section className="panel pack" aria-labelledby={headingId}>
      <h3 id={headingId}>Pack</h3>
      <KeyRing view={view} />
      {entries.length === 0 ? (
        <p className="pack-empty">{me ? "Nothing yet. Beat a room's guard to take its treasure." : "Only players carry items."}</p>
      ) : (
        <>
          <div className="pack-grid" role="group" aria-label="Items (arrow keys move between them)" onKeyDown={onGridKey}>
            {entries.map((e, i) => {
              const on = selected?.item === e.item;
              return (
                <button
                  key={e.item}
                  ref={(b) => { slots.current[i] = b; }}
                  className={`pack-slot${e.usable ? " usable" : ""}${e.passive ? " passive" : ""}`}
                  aria-label={slotLabel(e)}
                  aria-pressed={on}
                  aria-expanded={on}
                  aria-controls={detailsId}
                  onClick={() => setPicked(e.item)}
                >
                  <IconSvg name={e.item} size={28} title={e.name} />
                  <span className="pack-slot-name">{e.name}</span>
                  <span className="pack-slot-badge">{e.usable ? `${e.badge} · ready` : e.badge}</span>
                </button>
              );
            })}
          </div>
          <div id={detailsId} className="pack-details" role="region" aria-live="polite" aria-label="Item details">
            {selected && <Details key={selected.item} view={view} entry={selected} onAction={onAction} />}
          </div>
        </>
      )}
    </section>
  );
}

function KeyRing({ view }: { view: PlayerView }) {
  const keys = [...(viewer(view)?.keys ?? [])].sort((a, b) => a - b);
  const empty = Math.max(0, view.config.comboSize - keys.length);
  return (
    <div className="pack-keys">
      <span className="pack-keys-label">Keys</span>
      <ul className="pack-keyring" aria-label={keys.length ? `Your keys: ${keys.join(", ")}` : "Your keys: none"}>
        {keys.map((k, i) => (
          <li key={`${k}-${i}`} className="pack-key">
            <IconSvg name="key" size={14} title="Key" />
            <span>{k}</span>
          </li>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <li key={`empty-${i}`} className="pack-key empty" aria-hidden="true">—</li>
        ))}
      </ul>
      <span className="pack-keys-text">{keyRingText(view)}</span>
    </div>
  );
}

function Details({ view, entry, onAction }: { view: PlayerView; entry: PackEntry; onAction: ((a: Action) => void) | null }) {
  const rooms = entry.item === "scroll" ? scrollRooms(view) : [];
  const [room, setRoom] = useState("");
  const scrollRoom = rooms.includes(room) ? room : rooms[0] ?? "";
  const roomSelectId = useId();
  const use = () => {
    if (!onAction || !entry.usable) return;
    onAction(entry.item === "scroll" ? { type: "useItem", item: "scroll", room: scrollRoom } : { type: "useItem", item: entry.item });
  };
  return (
    <>
      <p className="pack-details-title">
        <IconSvg name={entry.item} size={20} title={entry.name} /> <b>{entry.name}</b>
        {entry.count > 1 && <span className="pack-details-count"> ×{entry.count}</span>}
      </p>
      <p>{ITEM_TEXT[entry.item] ?? ""}</p>
      {entry.consumable && <p className="pack-details-effect">{itemEffect(view, entry.item)} Free: your turn continues. Used up once used.</p>}
      {entry.passive && entry.note && (
        <p className={`pack-details-note${entry.badge.startsWith("not used") ? " unused" : ""}`}>{entry.note}</p>
      )}
      {entry.consumable && (
        <div className="pack-use">
          {entry.item === "scroll" && entry.usable && (
            <label htmlFor={roomSelectId}>
              Room{" "}
              <select id={roomSelectId} value={scrollRoom} onChange={(e) => setRoom(e.target.value)}>
                {rooms.map((r) => <option key={r} value={r}>{r.toUpperCase()}</option>)}
              </select>
            </label>
          )}
          <button className="primary" onClick={use} disabled={!entry.usable || !onAction}>
            {entry.verb} {entry.item === "scroll" && entry.usable ? `on ${scrollRoom.toUpperCase()}` : "now"}
          </button>
          {entry.reason && <p className="pack-reason">{entry.reason}</p>}
        </div>
      )}
    </>
  );
}
