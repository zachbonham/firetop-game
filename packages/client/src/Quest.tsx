import { useState } from "react";
import { candidateCombos, type PlayerView } from "@firetop/engine";
import { SeatMark } from "./SeatMark.js";
import {
  defaultJournalFilter, journal, objectives, roomKnowledge,
  type JournalFilter, type Objective,
} from "./objectives.js";
import "./quest.css";

const STATUS_ICON: Record<Objective["status"], string> = { done: "✓", current: "▶", todo: "○" };
const STATUS_TEXT: Record<Objective["status"], string> = { done: "done", current: "now", todo: "later" };

const FILTERS: { id: JournalFilter; label: string }[] = [
  { id: "since", label: "Since my turn" },
  { id: "mine", label: "Mine" },
  { id: "all", label: "All" },
];

/** The quest log (docs/ui-system.md 5.3): checklist, rooms, the chest and the journal. */
export function QuestPanel({ view }: { view: PlayerView }) {
  const list = objectives(view);
  return (
    <section className="panel quest">
      <h3>Quest</h3>
      <p className="quest-goal">Defeat {view.config.wizard.name.replace(/^The /, "the ")} and open his chest.</p>
      {list.length > 0 && (
        <>
          <ol className="quest-objectives">
            {list.map((o) => (
              <li key={o.id} className={`quest-objective is-${o.status}`}>
                <span className="quest-icon" aria-hidden="true">{STATUS_ICON[o.status]}</span>
                <span className="sr-only">{STATUS_TEXT[o.status]}: </span>
                <span className="quest-label">{o.label}</span>
                {o.progress && <span className="quest-progress">{o.progress}</span>}
              </li>
            ))}
          </ol>
          <p className="hint">
            You need {view.config.comboSize} keys to try the chest. Fall and you drop the keys you hold
            (in the maze or lair they turn up at the maze entrance) unless an Amulet of Return saves them.
          </p>
        </>
      )}
      <Rooms view={view} />
      <Chest view={view} />
      <Journal view={view} />
    </section>
  );
}

function Rooms({ view }: { view: PlayerView }) {
  const rooms = roomKnowledge(view);
  return (
    <div className="quest-section">
      <h4>Rooms</h4>
      <ul className="quest-rooms">
        {rooms.map((r) => (
          <li key={r.id} className={`quest-room is-${r.state}`}>
            <b>{r.id}</b>{" "}
            {r.state === "cleared" && <><span aria-hidden="true">✓ </span><span className="sr-only">cleared: </span></>}
            {r.state === "peeked" && <span aria-hidden="true">👁 </span>}
            {r.text}
            {r.state === "peeked" && <em> (only you know)</em>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Chest({ view }: { view: PlayerView }) {
  const candidates = candidateCombos(view.config.keyCount, view.config.comboSize, view.guesses);
  return (
    <div className="quest-section">
      <h4>The Warlock's chest</h4>
      {view.guesses.length === 0 ? <p>No guesses yet.</p> : (
        <ul className="quest-guesses">
          {view.guesses.map((g, i) => (
            <li key={i}>
              {view.players.find((p) => p.id === g.playerId)?.name}: {g.keys.join(", ")} → {g.correct} correct
            </li>
          ))}
        </ul>
      )}
      <p>
        {candidates.length} combination{candidates.length === 1 ? "" : "s"} still possible
        {candidates.length <= 8 ? `: ${candidates.map((c) => c.join("-")).join(", ")}` : ""}.
      </p>
    </div>
  );
}

function Journal({ view }: { view: PlayerView }) {
  const [chosen, setChosen] = useState<JournalFilter | null>(null);
  const spectator = view.viewerId === null;
  const filter: JournalFilter = spectator ? "all" : chosen ?? defaultJournalFilter(view);
  const events = journal(view, filter);
  const seatOf = (id: string | undefined) => (id ? view.players.findIndex((p) => p.id === id) : -1);
  return (
    <div className="quest-section log">
      <h4 id="quest-journal-title">Journal</h4>
      {!spectator && (
        <div className="quest-chips" role="group" aria-label="Journal filter">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setChosen(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
      {events.length === 0 ? <p className="hint">Nothing yet.</p> : (
        <ol aria-labelledby="quest-journal-title">
          {events.map((e, i) => {
            const seat = seatOf(e.playerId);
            return (
              <li key={`${e.turn}-${i}`} className={e.privateTo ? "private" : ""}>
                <small>t{e.turn}</small>
                {seat >= 0 && <SeatMark seat={seat} size={12} />} {e.text}
                {e.privateTo && <span className="sr-only"> (only you)</span>}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
