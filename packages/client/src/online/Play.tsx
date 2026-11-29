import { Announcer } from "../Announcer.js";
import { HelpButton } from "../Help.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { ITEM_NAMES, type Action, type NodeId } from "@firetop/engine";
import { ActionPanel, attackable } from "../ActionPanel.js";
import { Board } from "../Board.js";
import { CardPopup, Portrait, Vitals, cardsBetween, gameOverCard, roomCard, sinceMyLastTurn, type CardData } from "../Cards.js";
import { MazeTurned, describeNode } from "../describe.js";
import { SeatMark } from "../SeatMark.js";
import { PORTRAIT } from "../layout.js";
import { useIsPhone } from "../useBoardFocus.js";
import { CameraControls, useCamera } from "../camera.js";
import { Pack } from "../Pack.js";
import { QuestPanel } from "../Quest.js";
import { nextObjective } from "../objectives.js";
import { SettingsButton } from "../Settings.js";
import { ReportButton } from "./Report.js";
import { play } from "../audio.js";
import { cardCue, gameTrack } from "../soundCues.js";
import { SoundButton, useMusic, useViewCues } from "../useSound.js";
import { Tabs } from "../Tabs.js";
import { ApiError, api, type GameResponse, type StartedGame } from "./api.js";
import { WaitingRoom } from "./WaitingRoom.js";
import { parsePlayUrl, saveSeat, seatFor, timeLeft } from "./tokens.js";

/** Find this game's seat token: from the invite link's #fragment (then hidden), or saved on this device. */
function useSeat(): { gameId: string; token: string | null } | null {
  const [seat] = useState(() => {
    const parsed = parsePlayUrl(window.location.pathname, window.location.hash);
    if (!parsed) return null;
    if (parsed.token) {
      saveSeat(parsed.gameId, parsed.token);
      // Keep the token out of the address bar (screenshots, screen sharing). It's saved on this device.
      window.history.replaceState(null, "", `/play/${parsed.gameId}`);
      return parsed;
    }
    return { gameId: parsed.gameId, token: seatFor(parsed.gameId)?.token ?? null };
  });
  return seat;
}

export function Play() {
  const seat = useSeat();
  if (!seat) return <Message title="Not a game link">Game links look like <code>/play/&lt;game&gt;#&lt;seat&gt;</code>. <a href="/online">Start a game</a>.</Message>;
  if (!seat.token) {
    return (
      <Message title="Open your invite link">
        This device doesn't have a seat in game <code>{seat.gameId}</code>. Open the invite link you were sent
        (it ends with <code>#</code> and a long code). <a href="/online">Your games</a>
      </Message>
    );
  }
  return <OnlineGame gameId={seat.gameId} token={seat.token} />;
}

function OnlineGame({ gameId, token }: { gameId: string; token: string }) {
  const [game, setGame] = useState<GameResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<CardData[]>([]);
  const [selectedTo, setSelectedTo] = useState<NodeId | null>(null);
  const [selectedTile, setSelectedTile] = useState<string | null>(null);
  // Phones get the portrait board with everything else in a sheet under it.
  const phone = useIsPhone();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const boardRef = useRef<HTMLDivElement>(null);
  const latest = useRef<GameResponse | null>(null);

  /**
   * Keep only the newest response (a long-poll and an action can cross). Every
   * change to a game moves its rev up, so a response at the rev we already show
   * is the same game: skip it rather than redraw the whole board (each action
   * comes back twice, from the POST and from the long-poll it wakes).
   */
  const accept = useCallback((r: GameResponse) => {
    setOffline(false);
    if (latest.current && r.rev <= latest.current.rev) return;
    latest.current = r;
    setGame(r);
  }, []);

  // Load, then long-poll for other players' moves for as long as the page is open.
  useEffect(() => {
    const abort = new AbortController();
    let stopped = false;
    (async () => {
      let backoff = 1000;
      while (!stopped) {
        try {
          const rev = latest.current?.rev;
          const r = await api.getGame(gameId, token, rev === undefined ? { signal: abort.signal } : { rev, signal: abort.signal });
          accept(r);
          backoff = 1000;
          if (r.status !== "active" && r.status !== "waiting") break; // game over: nothing more will happen
        } catch (e) {
          if (stopped) return;
          if (e instanceof ApiError && [401, 404, 410].includes(e.status)) {
            setFatal(e.status === 401 ? "This device's seat token isn't valid for this game. Open your invite link again." : e.message);
            return;
          }
          setOffline(true);
          await new Promise((res) => setTimeout(res, backoff));
          backoff = Math.min(backoff * 2, 30_000);
        }
      }
    })();
    return () => {
      stopped = true;
      abort.abort();
    };
  }, [gameId, token, accept]);

  // Tick the countdown.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const view = game?.view ?? undefined;
  const me = view?.players.find((p) => p.id === view.viewerId);
  const myTurn = !!view && !!game && game.status === "active" && view.currentPlayerId === view.viewerId && view.phase !== "finished";
  useEffect(() => {
    setSelectedTo(null);
    setSelectedTile(null);
  }, [game?.seq]);

  // Sound (docs/audio.md): the lobby loop while waiting, then the game loop and the cues.
  const status = game?.status;
  useMusic(!status ? null : status === "waiting" ? "lobby" : gameTrack(view));
  useViewCues(status === "waiting" ? null : view, { abandoned: status === "abandoned" });
  const lastStatus = useRef(status);
  useEffect(() => {
    if (lastStatus.current === "waiting" && status === "active") play("uiStart");
    lastStatus.current = status;
  }, [status]);
  // Phones: the camera comes back to you when your turn starts, when you move and when a card
  // closes; never during other players' turns.
  const cam = useCamera({
    wrapRef: boardRef,
    enabled: phone,
    me: view?.me?.pos ?? null,
    followKey: `${myTurn ? view?.turn : "-"}|${view?.me?.pos ?? ""}|${cards.length > 0}`,
    aspect: PORTRAIT.width / PORTRAIT.height,
  });

  // When someone wins, every player gets the game-over card (once per visit), not only the
  // winner. A winner whose own move just popped up its Victory card doesn't get a second one.
  const overShown = useRef(false);
  useEffect(() => {
    if (overShown.current || game?.status !== "finished" || !game.view) return;
    const card = gameOverCard(game.view);
    if (!card) return;
    overShown.current = true;
    setCards((c) => (c.some((x) => x.tone === "victory") ? c : [...c, card]));
  }, [game]);

  const send = async (action: Action) => {
    if (!game?.view || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.act(gameId, token, action, game.seq);
      const shown = r.view ? cardsBetween(game.view, r.view) : [];
      if (shown.length) setCards(shown);
      accept(r);
    } catch (e) {
      if (e instanceof ApiError && (e.code === "stale_seq" || e.code === "game_over")) {
        // Someone else moved first (or the game ended): show the latest and let the player retry.
        accept(await api.getGame(gameId, token));
        setError(e.code === "stale_seq" ? "The game moved on before your action arrived: check the board and try again." : "This game is over.");
      } else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (fatal) return <Message title="Can't open this game">{fatal} <a href="/online">Your games</a></Message>;
  if (game?.status === "waiting") return <WaitingRoom game={game} token={token} onUpdate={accept} />;
  if (!game || !view || !me) return <Message title="Loading…">{offline ? "Can't reach the game server; retrying…" : "Fetching the game."}</Message>;

  const current = view.players.find((p) => p.id === view.currentPlayerId);
  const currentIdx = view.players.findIndex((p) => p.id === view.currentPlayerId);
  const moveTargets = new Set(myTurn ? view.me?.moveOptions.map((o) => o.to) ?? [] : []);
  const onNodeClick = (id: NodeId) => {
    if (!myTurn || !moveTargets.has(id)) return;
    if (attackable(view, id).length === 0) void send({ type: "move", to: id });
    else setSelectedTo(id);
  };
  const onRoomClick = (room: string) => {
    const pub = view.rooms[room];
    const card = pub?.revealed && pub.encounter
      ? roomCard(room, pub.encounter, { cleared: pub.cleared })
      : view.me?.peeks[room] ? roomCard(room, view.me.peeks[room], { secret: true }) : null;
    if (!card) return;
    play(cardCue(card.tone));
    setCards([card]);
  };
  const winner = view.players.find((p) => p.id === view.winner);
  const news = game.status === "active" ? sinceMyLastTurn(view).length : 0;
  const actions = myTurn ? (
    // The tile pickers must match the board: on phones the maze is drawn turned.
    <MazeTurned.Provider value={phone}>
      <ActionPanel
        view={view}
        onAction={(a) => void send(a)}
        onPickTarget={onNodeClick}
        selectedTo={selectedTo}
        setSelectedTo={setSelectedTo}
        selectedTile={selectedTile}
        setSelectedTile={setSelectedTile}
      />
    </MazeTurned.Provider>
  ) : game.status === "active" && current ? (
    <div className="actions waiting">
      <p>Waiting for <b>{current.name}</b>{game.seats.find((s) => s.playerId === current.id)?.bot ? " (bot)" : ""}.</p>
      <p className="hint">This page updates by itself. You can close it and come back with the same link.</p>
    </div>
  ) : null;
  // HUD: your health, stats and keys, and what to do next. Always in view (top of the sheet on phones).
  const hud = (
    <div className="hud">
      <Vitals player={me} seat={view.players.indexOf(me)} />
      {game.status === "active" && me.status === "active" && <p className="objective">{nextObjective(view)}</p>}
    </div>
  );
  const details = (
    <Tabs
      label="Game details"
      tabs={[
        { id: "quest", title: "Quest", ...(news ? { badge: news } : {}), panel: <QuestPanel view={view} /> },
        { id: "pack", title: "Pack", panel: <Pack view={view} onAction={myTurn ? (a: Action) => void send(a) : null} /> },
        { id: "players", title: "Players", panel: <Players game={game as StartedGame} /> },
      ]}
    />
  );
  const gameplay = view.me && me.status === "active" && game.status === "active"
    ? { settings: view.me.settings, onChange: (settings: Partial<typeof view.me.settings>) => void send({ type: "setSettings", settings }) }
    : undefined;

  return (
    <div className={`game online${phone ? " shell" : ""}`}>
      <header className="topbar">
        <a href="/online" className="home" title="Your games">⛰</a>
        <b>Turn {view.turn}</b>
        {game.status === "active" && current && (
          <span>
            <SeatMark seat={currentIdx} /> {myTurn ? <b>Your turn</b> : <>{current.name}'s turn</>}
            {game.deadline && <span className="hint"> · times out {timeLeft(game.deadline, now)}</span>}
          </span>
        )}
        <span className="spacer" />
        {offline && <span className="error">offline, retrying…</span>}
        {busy && <span className="hint">sending…</span>}
        <span className="hint">You are <b>{me.name}</b></span>
        <ReportButton gameId={gameId} token={token} seq={game.seq} turn={view.turn} />
        <SoundButton />
        <SettingsButton {...(gameplay ? { gameplay } : {})} />
        <HelpButton label="?" />
      </header>

      <Announcer view={view} />
      {cards.length > 0 && <CardPopup cards={cards} onClose={() => setCards([])} />}
      {error && <div className="error banner" role="alert" onClick={() => setError(null)}>{error} <small>(click to dismiss)</small></div>}
      {game.status === "finished" && <div className="win banner">🏆 {winner?.id === me.id ? "You win!" : `${winner?.name ?? "Someone"} wins.`}</div>}
      {game.status === "abandoned" && <div className="error banner">This game was abandoned: no players were left. Nobody wins.</div>}
      {me.status === "removed" && game.status === "active" && <div className="error banner">You missed too many turns and left the game. You can still watch.</div>}

      <div className="main">
        <div className="board-col" onKeyDown={cam.onKeyDown}>
          <div className="board-wrap" ref={boardRef}>
            <Board
              style={cam.boardStyle}
              view={view}
              moveTargets={moveTargets}
              selected={selectedTo}
              selectedTile={selectedTile}
              onNodeClick={onNodeClick}
              onTileClick={(r, c) => { if (myTurn && view.phase === "roll") setSelectedTile(`${r}:${c}`); }}
              onRoomClick={onRoomClick}
              {...(phone ? { layout: PORTRAIT } : {})}
            />
          </div>
          {phone && <CameraControls cam={cam} />}
        </div>

        {phone ? (
          <aside className={`side sheet${sheetOpen ? " open" : ""}`}>
            <button className="sheet-handle" aria-expanded={sheetOpen} onClick={() => setSheetOpen(!sheetOpen)}>
              {sheetOpen ? "▼ Back to the board" : `▲ Quest, pack & players${news ? ` · ${news} new` : ""}`}
            </button>
            {hud}
            {actions}
            {sheetOpen && details}
          </aside>
        ) : (
          <aside className="side">
            {hud}
            {actions}
            {details}
          </aside>
        )}
      </div>
    </div>
  );
}

function Players({ game }: { game: StartedGame }) {
  const view = game.view;
  return (
    <section className="panel">
      <h3>Players</h3>
      {view.players.map((p, i) => {
        const bot = game.seats.find((s) => s.playerId === p.id)?.bot;
        const mine = p.id === view.viewerId;
        return (
          <div key={p.id} className={`player${p.id === view.currentPlayerId ? " current" : ""}${p.status !== "active" ? " removed" : ""}`}>
            <div>
              <Portrait archetype={p.archetype} seat={i} /> <b>{p.name}</b> <small>{p.archetype}{bot ? " · bot" : ""}{mine ? " · you" : ""}</small>
            </div>
            <div className="stats-line">
              Skill {p.skill} · Stamina <meter min={0} max={p.maxStamina} value={p.stamina} /> {p.stamina}/{p.maxStamina} · Luck {p.luck}
            </div>
            <div className="stats-line">
              Keys {p.keys.length ? [...p.keys].sort((a, b) => a - b).map((k) => `🔑${k}`).join(" ") : "none"} · {describeNode(p.pos)}
            </div>
            <div className="stats-line">Items {p.items.length ? p.items.map((it) => ITEM_NAMES[it]).join(", ") : "none"}</div>
            <div className="flags">
              {p.campReached && <span>wakes at camp</span>}
              {p.wizardBeaten && <span>wizard beaten</span>}
              {p.protected && <span>protected</span>}
              {p.skipNextTurn && <span>skips next turn</span>}
              {p.status === "removed" && <span>left the game</span>}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="setup online">
      <section className="card">
        <h2>{title}</h2>
        <p>{children}</p>
      </section>
    </div>
  );
}
