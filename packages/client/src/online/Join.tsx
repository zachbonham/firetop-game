import { HelpButton } from "../Help.js";
import { useEffect, useState } from "react";
import type { Archetype } from "@firetop/engine";
import { Portrait } from "../Cards.js";
import { seatColor } from "../describe.js";
import { ApiError, api, type PublicLog } from "./api.js";
import { HeroPicker } from "./heroes.js";
import { Message } from "./Play.js";
import { parseJoinUrl, saveSeat, seatFor } from "./tokens.js";
import { SoundButton, useMusic } from "../useSound.js";

/**
 * The game's invite link, /join/<game>#<invite token>: one link for every open seat.
 * The visitor picks a name and hero and takes the next open seat; the server answers
 * with a seat token of their own, saved on this device, and the game page takes over.
 */
export function Join() {
  const [link] = useState(() => parseJoinUrl(window.location.pathname, window.location.hash));
  const [already] = useState(() => (link ? seatFor(link.gameId) !== null : false));
  const [lobby, setLobby] = useState<PublicLog | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [archetype, setArchetype] = useState<Archetype>("warrior");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useMusic("lobby");

  // This device already has a seat in the game (e.g. the creator opening their own invite): go there.
  useEffect(() => {
    if (link && already) window.location.replace(`/play/${link.gameId}`);
  }, [link, already]);

  useEffect(() => {
    if (!link?.invite || already) return;
    api.publicLog(link.gameId).then(setLobby, (e: unknown) => setLoadError(e instanceof ApiError ? e.message : String(e)));
  }, [link, already]);

  if (!link) return <Message title="Not an invite link">Invite links look like <code>/join/&lt;game&gt;#&lt;invite&gt;</code>. <a href="/online">Start a game</a>.</Message>;
  if (already) return <Message title="Opening your game…">This device already has a seat in this game.</Message>;
  if (!link.invite) {
    return (
      <Message title="Incomplete invite link">
        This link is missing its code (the part after <code>#</code>). Ask for the invite link again, or check it was copied
        whole. <a href="/online">Your games</a>
      </Message>
    );
  }
  if (loadError) return <Message title="Can't open this game">{loadError} <a href="/online">Your games</a></Message>;
  if (!lobby) return <Message title="Loading…">Looking up the game.</Message>;
  if (lobby.status !== "waiting") {
    return <Message title="This game has already started">It's under way, so this invite link no longer works. <a href="/online">Start a game of your own</a>.</Message>;
  }
  const openIdx = lobby.seats.findIndex((s) => s.status === "open");
  if (openIdx < 0) return <Message title="This game is full">Every seat is taken. <a href="/online">Start a game of your own</a>.</Message>;
  const openCount = lobby.seats.filter((s) => s.status === "open").length;

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await api.join(link.gameId, link.invite!, name.trim(), archetype);
      saveSeat(link.gameId, r.token, name.trim());
      window.location.replace(`/play/${link.gameId}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : String(e));
      setBusy(false);
      // Someone else may have taken the last seat, or the game started: show what's true now.
      if (e instanceof ApiError && e.status === 409) api.publicLog(link.gameId).then(setLobby, () => {});
    }
  };

  return (
    <div className="setup online">
      <h1>Firetop Mountain <small>you're invited</small> <HelpButton /> <SoundButton /></h1>
      <section className="card">
        <h2>Join the game</h2>
        <form
          className="claim"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) void join();
          }}
        >
          <label>Your name <input value={name} maxLength={24} autoFocus placeholder="Your name" onChange={(e) => setName(e.target.value)} /></label>
          <HeroPicker value={archetype} color={seatColor(openIdx)} onChange={setArchetype} />
          <div className="row">
            <button type="submit" className="primary" disabled={busy || !name.trim()}>{busy ? "Joining…" : "Join"}</button>
          </div>
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <h2>Players <small>{openCount} seat{openCount === 1 ? "" : "s"} left</small></h2>
        <ul className="waiting-seats">
          {lobby.seats.map((s, i) => (
            <li key={s.playerId} className={s.status === "open" ? "open" : ""}>
              {s.archetype && s.status !== "open"
                ? <Portrait archetype={s.archetype} seat={i} size={32} />
                : <span className="portrait open-seat" style={{ width: 32, height: 32, borderColor: seatColor(i) }}>?</span>}
              {s.status === "open"
                ? <span className="hint">{i === openIdx ? "your seat, once you join" : "open"}</span>
                : <span><b>{s.name}</b> <small>{s.archetype}{s.bot ? " · bot" : ""}</small></span>}
            </li>
          ))}
        </ul>
      </section>
      <p className="hint"><a href="/online">Your games</a></p>
    </div>
  );
}
