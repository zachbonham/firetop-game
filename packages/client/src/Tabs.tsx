import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

export interface Tab {
  id: string;
  title: string;
  /** A count shown on the tab (e.g. new events), read as part of its name. */
  badge?: number;
  panel: ReactNode;
}

/**
 * Tabs following the ARIA tabs pattern: one tab stop, Left/Right/Home/End move between tabs
 * and select them, the panel is labelled by its tab. Only the selected panel is rendered.
 */
export function Tabs({ tabs, label, initial }: { tabs: Tab[]; label: string; initial?: string }) {
  const base = useId();
  const [chosen, setChosen] = useState(initial ?? tabs[0]?.id);
  const selected = tabs.some((t) => t.id === chosen) ? chosen : tabs[0]?.id;
  const refs = useRef(new Map<string, HTMLButtonElement>());

  const onKeyDown = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === selected);
    const next = e.key === "ArrowRight" ? (i + 1) % tabs.length
      : e.key === "ArrowLeft" ? (i - 1 + tabs.length) % tabs.length
      : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    const id = tabs[next]!.id;
    setChosen(id);
    refs.current.get(id)?.focus();
  };

  const current = tabs.find((t) => t.id === selected);
  return (
    <div className="tabs">
      <div role="tablist" aria-label={label} className="tablist" onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <button
            key={t.id}
            ref={(el) => { if (el) refs.current.set(t.id, el); else refs.current.delete(t.id); }}
            role="tab"
            id={`${base}-tab-${t.id}`}
            aria-selected={t.id === selected}
            aria-controls={`${base}-panel-${t.id}`}
            tabIndex={t.id === selected ? 0 : -1}
            onClick={() => setChosen(t.id)}
          >
            {t.title}
            {t.badge ? <span className="tab-badge" aria-label={`, ${t.badge} new`}>{t.badge}</span> : null}
          </button>
        ))}
      </div>
      {current && (
        <div role="tabpanel" id={`${base}-panel-${current.id}`} aria-labelledby={`${base}-tab-${current.id}`} className="tabpanel">
          {current.panel}
        </div>
      )}
    </div>
  );
}
