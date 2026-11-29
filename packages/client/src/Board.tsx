import {
  ENTRY_ROW, E, ITEM_NAMES, MAZE_SIZE, N, S, W, ROOM_IDS, isMazeTile, locationOf, openings,
  type Encounter, type GameState, type NodeId, type PeekedEncounter, type PlayerView, type PublicEncounter, type TileType,
} from "@firetop/engine";
import { EDGES, LANDSCAPE, type BoardLayout } from "./layout.js";
import { useContext, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { MazeTurned, describeNode, encounterLabel, seatColor, seatShape, targetLabel } from "./describe.js";
import { Icon, type IconName } from "./art/icons.js";
import { seatShapePath, seatTextDy } from "./SeatMark.js";

interface Props {
  /**
   * What the viewer may see; the board draws from this alone (that's all an
   * online client has). null = god view: draw from `state` instead.
   */
  view: PlayerView | null;
  /** The full state: only needed (and only read) for the god view. */
  state?: GameState;
  /** God view only: whose maze tiles to draw. */
  mazeOf?: string | null;
  moveTargets: Set<NodeId>;
  selected: NodeId | null;
  selectedTile: string | null;
  onNodeClick: (id: NodeId) => void;
  onTileClick: (row: number, col: number) => void;
  /** Clicking a room that isn't a move target (e.g. to show its card). */
  onRoomClick?: (room: string) => void;
  /** Board geometry: LANDSCAPE (default) or PORTRAIT for phones. */
  layout?: BoardLayout;
  /** Inline style for the svg (the phone camera sets its width). */
  style?: CSSProperties;
}

type AnyEncounter = Encounter | PublicEncounter | PeekedEncounter;

/** A room's emblem: its item once cleared (what was found), else its guard. */
export function encounterIcon(e: AnyEncounter, cleared = false): IconName {
  if (cleared && "item" in e && e.item) return e.item;
  if (cleared && "key" in e && e.key !== null && e.key !== undefined) return "key";
  return e.kind === "monster" ? "monster" : "trap";
}

const BIG: Record<string, { icon: IconName; label: string }> = {
  entrance: { icon: "entrance", label: "Entrance" },
  camp: { icon: "camp", label: "Camp" },
  maze: { icon: "maze", label: "Maze" },
  lair: { icon: "lair", label: "Lair" },
};

/** A maze tile as the board should draw it. */
interface TileInfo {
  /** Known tile type (revealed, being flipped, or god view). */
  type: TileType | null;
  /** The owner's rotation, if they have revealed it. */
  rotation: number | undefined;
  flipping: boolean;
}

export function Board(p: Props) {
  const L = p.layout ?? LANDSCAPE;
  const {
    positions: POSITIONS, mazeOrigin: MAZE_ORIGIN, lair: LAIR_POS, tile: TILE, width: WIDTH, height: HEIGHT,
    roomCenters: ROOM_LABEL_POS, tileCenter, positionOf, mazeAhead: AHEAD, hiddenAt: HIDDEN,
  } = L;
  const god = p.view === null;
  const state = p.state;
  if (god && !state) throw new Error("Board: the god view needs the full state");
  const rooms = god ? null : p.view!.rooms;
  const players = god
    ? state!.players.map((pl) => ({ id: pl.id, name: pl.name, pos: pl.pos, status: pl.status }))
    : p.view!.players.map((pl) => ({ id: pl.id, name: pl.name, pos: pl.pos, status: pl.status }));
  const dropped = god ? state!.dropped : p.view!.dropped;
  const currentId = god ? state!.players[state!.currentIndex]?.id : p.view!.currentPlayerId;

  // Keyboard: the board's targets (move targets, and rooms whose card you can open) form one
  // tab stop. Arrow keys move between them by position on screen; Enter or Space picks.
  const [active, setActive] = useState<string | null>(null);
  const focusables: { key: string; x: number; y: number }[] = [];
  const nodeLabel = (id: NodeId) => (god ? describeNode(id) : targetLabel(p.view!, id));
  // One tab stop (roving tabindex): the last target focused if it's still there, else the
  // first. Set after render, once every target is known.
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const els = [...(svgRef.current?.querySelectorAll<SVGElement>("[data-focus]") ?? [])];
    const stop = els.find((el) => el.getAttribute("data-focus") === active) ?? els[0];
    for (const el of els) el.setAttribute("tabindex", el === stop ? "0" : "-1");
    // A square that stopped being a target (you moved, a card closed) keeps no tabindex: it's hidden
    // from screen readers now, so it mustn't be focusable either.
    for (const el of svgRef.current?.querySelectorAll<SVGElement>("[tabindex]:not([data-focus])") ?? []) {
      if (el !== svgRef.current) el.removeAttribute("tabindex");
    }
    // If the focused square stopped being a target (you just moved), keep focus on the board.
    const svg = svgRef.current, focused = document.activeElement;
    if (svg && focused && focused !== svg && svg.contains(focused) && !focused.hasAttribute("data-focus")) (stop ?? svg).focus();
  });
  const pickKeys = (e: KeyboardEvent, pick: () => void) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
  };
  const onArrow = (e: KeyboardEvent<SVGSVGElement>) => {
    const dirs: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    const svg = e.currentTarget;
    const from = (document.activeElement as Element | null)?.getAttribute("data-focus") ?? null;
    const here = focusables.find((x) => x.key === from);
    if (!here) return;
    let next: string | undefined;
    if (e.key === "Home") next = focusables[0]?.key;
    else if (e.key === "End") next = focusables[focusables.length - 1]?.key;
    else if (dirs[e.key]) {
      const [dx, dy] = dirs[e.key]!;
      let best = Infinity;
      for (const c of focusables) {
        if (c.key === here.key) continue;
        const vx = c.x - here.x, vy = c.y - here.y;
        const along = vx * dx + vy * dy;
        if (along <= 0) continue;
        const across = Math.abs(vx * dy - vy * dx);
        const score = along + across * 2;
        if (score < best) { best = score; next = c.key; }
      }
    }
    if (!next) return;
    e.preventDefault();
    setActive(next);
    svg.querySelector<SVGElement>(`[data-focus="${CSS.escape(next)}"]`)?.focus();
  };

  const tileInfo: (r: number, c: number) => TileInfo = god
    ? (() => {
      const owner = state!.players.find((x) => x.id === p.mazeOf);
      const flip = state!.pendingFlip && currentId === p.mazeOf ? state!.pendingFlip : null;
      return (r, c) => ({
        type: state!.mazeTiles[r * MAZE_SIZE + c]!,
        rotation: owner?.maze[`${r}:${c}`],
        flipping: !!flip && flip.row === r && flip.col === c,
      });
    })()
    : (() => {
      const mine = new Map((p.view!.me?.maze ?? []).map((t) => [`${t.row}:${t.col}`, t]));
      const flip = p.view!.me?.pendingFlip;
      return (r, c) => {
        const t = mine.get(`${r}:${c}`);
        const flipping = !!flip && flip.row === r && flip.col === c;
        return { type: t?.type ?? (flipping ? flip!.type : null), rotation: t?.rotation, flipping };
      };
    })();

  // Group player tokens by node.
  const byNode = new Map<NodeId, { id: string; name: string; idx: number }[]>();
  const hidden: { id: string; name: string; idx: number }[] = [];
  players.forEach((pl, idx) => {
    if (pl.status !== "active") return;
    if (pl.pos === "maze:hidden") {
      hidden.push({ ...pl, idx });
      return;
    }
    const list = byNode.get(pl.pos) ?? [];
    list.push({ ...pl, idx });
    byNode.set(pl.pos, list);
  });

  const roomBoxes = ROOM_IDS.map((room) => {
    const squares = [...POSITIONS.entries()].filter(([id]) => locationOf(id) === room).map(([, pt]) => pt);
    const xs = squares.map((s) => s.x);
    const x0 = Math.min(...xs) - 20, x1 = Math.max(...xs) + 20;
    const c = ROOM_LABEL_POS[room]!;
    const real = god ? state!.rooms[room]! : null;
    const pub = rooms?.[room];
    const cleared = real ? real.cleared : pub!.cleared;
    let enc: AnyEncounter | null = null;
    let secret = false;
    if (real) {
      enc = real.encounter;
      secret = !real.revealed;
    } else if (pub!.revealed && pub!.encounter) enc = pub!.encounter;
    else if (p.view!.me?.peeks[room]) {
      enc = p.view!.me.peeks[room]!;
      secret = true;
    }
    const label = enc ? `${secret && !god ? "📜 " : ""}${encounterLabel(enc)}` : "";
    // The narrow portrait board has no room for the loot under a room: its emblem shows it, and
    // the card and the spoken name have it in full.
    const shown = L.portrait ? label.split(" · ")[0]! : label;
    const clickable = !!p.onRoomClick && !!enc;
    // Portrait: paths leave a room from its top right, so the name sits top left.
    const plaqueX = L.portrait ? x0 + 17 : c.x;
    const focusKey = `room:${room}`;
    if (clickable) focusables.push({ key: focusKey, x: c.x, y: c.y });
    const a11y = clickable
      ? {
        role: "button", "data-focus": focusKey,
        "aria-label": `Room ${room.toUpperCase()}: ${label.replace(/^📜 /, "")}${cleared ? ", cleared" : ""}${secret && !god ? " (seen with your scroll)" : ""}. Show its card`,
        onFocus: () => setActive(focusKey),
        onKeyDown: (e: KeyboardEvent) => pickKeys(e, () => p.onRoomClick!(room)),
      }
      : { "aria-hidden": true };
    return (
      <g key={room} className={`room${cleared ? " cleared" : ""}${clickable ? " clickable" : ""}`} onClick={clickable ? () => p.onRoomClick!(room) : undefined} data-room={room} {...a11y}>
        <rect x={x0} y={c.y - 22} width={x1 - x0} height={44} rx={12} className="chamber rough" />
        <rect x={x0 + 4} y={c.y - 18} width={x1 - x0 - 8} height={36} rx={9} className="chamber-floor" />
        <g className="plaque">
          <rect x={plaqueX - 17} y={c.y - 34} width={34} height={16} rx={3} />
          <text x={plaqueX} y={c.y - 22}>{room.toUpperCase()}</text>
        </g>
        <g transform={`translate(${x1 - 2} ${c.y - 22})`}>
          <circle r={12} className={`emblem${secret ? " secret" : ""}`} />
          {enc ? <Icon name={encounterIcon(enc, cleared)} size={17} /> : <Icon name="unknown" size={20} />}
          {cleared && <text x={0} y={23} className="cleared-mark">✓</text>}
        </g>
        <text x={c.x} y={c.y + 36} className={`room-enc${secret ? " secret" : ""}`}>
          {shown}
          <title>{enc ? describeForTitle(enc) : "Nobody has entered this room yet."}</title>
        </text>
      </g>
    );
  });

  const square = ([id, pt]: [NodeId, { x: number; y: number }]) => {
    const big = BIG[id];
    const target = p.moveTargets.has(id);
    const cls = ["sq", big ? "big" : "", id.startsWith("p:") ? "path" : "room-sq", target ? "target" : "", p.selected === id ? "selected" : ""].join(" ");
    if (target) focusables.push({ key: id, x: pt.x, y: pt.y });
    const a11y = target
      ? {
        role: "button", "data-focus": id, "aria-label": nodeLabel(id), "aria-pressed": p.selected === id,
        onFocus: () => setActive(id),
        onKeyDown: (e: KeyboardEvent) => pickKeys(e, () => p.onNodeClick(id)),
      }
      : { "aria-hidden": true };
    return (
      <g key={id} onClick={() => p.onNodeClick(id)} className={target ? "clickable" : ""} data-node={id} {...a11y}>
        {/* Invisible, larger hit area so small squares are easy to click (and tap). */}
        <circle cx={pt.x} cy={pt.y} r={big ? 26 : L.portrait ? 17 : 14} fill="transparent" />
        {big ? (
          <>
            <circle cx={pt.x} cy={pt.y} r={21} className={`${cls} rough`} />
            <Icon name={big.icon} x={pt.x} y={pt.y} size={26} color="#d9cfa8" />
            <text x={pt.x} y={pt.y + (L.portrait ? (id === "lair" || id === "camp" ? -28 : 40) : id === "lair" ? 40 : -28)} className="big-label">{big.label}</text>
          </>
        ) : (
          <rect x={pt.x - 9} y={pt.y - 9} width={18} height={18} rx={4} className={cls} />
        )}
        {p.selected === id && <text x={pt.x} y={pt.y + (big ? -12 : 4)} className="state-glyph">✓</text>}
        <title>{id}</title>
      </g>
    );
  };
  // Path squares go under the rooms, so a room's name and label stay readable where a path runs close.
  const all = [...POSITIONS.entries()];
  const pathSquares = all.filter(([id]) => id.startsWith("p:")).map(square);
  const squares = all.filter(([id]) => !id.startsWith("p:")).map(square);

  const tiles = [];
  for (let r = 0; r < MAZE_SIZE; r++) {
    for (let c = 0; c < MAZE_SIZE; c++) {
      const key = `${r}:${c}`;
      const id = `m:${r}:${c}`;
      const { type, rotation: rot, flipping } = tileInfo(r, c);
      const showType: TileType | null = rot !== undefined || flipping || god ? type : null;
      const target = p.moveTargets.has(id);
      const facedown = rot === undefined && !flipping;
      const cls = ["tile", facedown ? "facedown" : "", target ? "target" : "", flipping ? "flipping" : "", p.selectedTile === key ? "selected" : ""].join(" ");
      const tc = tileCenter(r, c);
      const x = tc.x - TILE / 2, y = tc.y - TILE / 2;
      if (target) focusables.push({ key: id, x: tc.x, y: tc.y });
      const a11y = target
        ? {
          role: "button", "data-focus": id, "aria-label": nodeLabel(id),
          onFocus: () => setActive(id),
          onKeyDown: (e: KeyboardEvent) => pickKeys(e, () => p.onNodeClick(id)),
        }
        : { "aria-hidden": true };
      tiles.push(
        <g key={key} onClick={() => (target ? p.onNodeClick(id) : p.onTileClick(r, c))} className="clickable" data-node={id} {...a11y}>
          <rect x={x + 1} y={y + 1} width={TILE - 2} height={TILE - 2} rx={3} className={cls} />
          {facedown && !god && !flipping && <Rune cx={x + TILE / 2} cy={y + TILE / 2} />}
          {p.selectedTile === key && <text x={x + TILE - 9} y={y + 13} className="state-glyph">↻</text>}
          {showType && (
            <TilePaths cx={x + TILE / 2} cy={y + TILE / 2} size={TILE} mask={openings(showType, rot ?? 0)} ghost={rot === undefined} />
          )}
          <title>{`${id}${showType ? ` ${showType}` : ""}${rot === undefined && god ? " (not revealed by this player)" : ""}`}</title>
        </g>,
      );
    }
  }

  const entry = tileCenter(ENTRY_ROW, 0);
  const mazeSq = POSITIONS.get("maze")!;
  const mazeW = MAZE_SIZE * TILE;

  return (
    <MazeTurned.Provider value={L.mazeTurned}>
    <svg
      ref={svgRef} tabIndex={-1} style={p.style} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="board" role="group"
      aria-label={focusables.length ? "Game board. Arrow keys move between the squares you can pick; Enter picks." : "Game board"}
      onKeyDown={onArrow}
    >
      <g aria-hidden="true">
      <BoardDefs />
      <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="url(#ground)" />
      {!L.portrait && <Mountain layout={L} />}
      <rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="url(#vignette)" pointerEvents="none" />
      </g>

      <g aria-hidden="true">
      {EDGES.map(([a, b]) => {
        const pa = POSITIONS.get(a)!, pb = POSITIONS.get(b)!;
        return <line key={`${a}|${b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} className="corridor" />;
      })}
      <line x1={mazeSq.x} y1={mazeSq.y} x2={entry.x - (AHEAD.x * TILE) / 2} y2={entry.y - (AHEAD.y * TILE) / 2} className="corridor" />
      {[0, 1, 2, 3].map((r) => {
        const t = tileCenter(r, MAZE_SIZE - 1);
        return <line key={r} x1={t.x + (AHEAD.x * TILE) / 2} y1={t.y + (AHEAD.y * TILE) / 2} x2={LAIR_POS.x} y2={LAIR_POS.y} className="corridor exit" />;
      })}
      </g>
      {pathSquares}
      {roomBoxes}
      <rect x={MAZE_ORIGIN.x - 6} y={MAZE_ORIGIN.y - 6} width={mazeW + 12} height={mazeW + 12} rx={8} className="maze-frame rough" aria-hidden="true" />
      {squares}
      <g className="maze">{tiles}</g>
      {/* Path squares are drawn under the rooms so room names stay readable, but a square you can
          move to must never lose a click to a room's label or emblem drawn over it: give each target
          path square a click area above everything else. (The square itself stays the keyboard target.) */}
      <g className="hit-layer" aria-hidden="true">
        {[...p.moveTargets].filter((id) => id.startsWith("p:")).map((id) => {
          const pt = POSITIONS.get(id);
          if (!pt) return null;
          return <circle key={id} data-hit={id} cx={pt.x} cy={pt.y} r={L.portrait ? 17 : 14} fill="transparent" className="clickable" onClick={() => p.onNodeClick(id)} />;
        })}
      </g>
      <g aria-hidden="true">
      {Object.entries(dropped).map(([node, keys]) => {
        const pt = positionOf(node);
        if (!pt) return null;
        return (
          <g key={node} className="dropped" pointerEvents="none">
            <Icon name="key" x={pt.x - 8} y={pt.y + 22} size={14} color="#f0c24a" />
            <text x={pt.x + 1} y={pt.y + 26}>{keys.join(",")}</text>
          </g>
        );
      })}
      {[...byNode.entries()].map(([node, list]) => {
        const pt = positionOf(node);
        if (!pt) return null;
        return list.map((pl, i) => (
          <Token key={pl.id} x={pt.x + (i - (list.length - 1) / 2) * 19} y={pt.y - (isMazeTile(node) ? 0 : 3)} idx={pl.idx} name={pl.name} current={pl.id === currentId} />
        ));
      })}
      {hidden.map((pl, i) => (
        <Token key={pl.id} x={HIDDEN.x + i * 21} y={HIDDEN.y} idx={pl.idx} name={pl.name} current={pl.id === currentId} />
      ))}
      {hidden.length > 0 && <text x={HIDDEN.x + hidden.length * 21} y={HIDDEN.y + 4} className="hint">in the maze (position hidden)</text>}
      </g>
    </svg>
    </MazeTurned.Provider>
  );
}

function describeForTitle(e: AnyEncounter): string {
  return encounterLabel(e);
}

/** Shared SVG definitions: ground texture, rough edges, vignette. */
function BoardDefs() {
  return (
    <defs>
      <radialGradient id="ground" cx="45%" cy="55%" r="80%">
        <stop offset="0%" stopColor="#3a3227" />
        <stop offset="60%" stopColor="#2a241d" />
        <stop offset="100%" stopColor="#1a1612" />
      </radialGradient>
      <radialGradient id="vignette" cx="50%" cy="50%" r="75%">
        <stop offset="65%" stopColor="#000" stopOpacity={0} />
        <stop offset="100%" stopColor="#000" stopOpacity={0.55} />
      </radialGradient>
      <filter id="rough" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves={2} seed={3} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={4} />
      </filter>
      <linearGradient id="stone" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#6e665a" />
        <stop offset="100%" stopColor="#4a443b" />
      </linearGradient>
      <linearGradient id="slate" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#3b3a45" />
        <stop offset="100%" stopColor="#25242c" />
      </linearGradient>
    </defs>
  );
}

/** A dark mountain silhouette behind the maze and lair. */
function Mountain({ layout }: { layout: BoardLayout }) {
  const { mazeOrigin: MAZE_ORIGIN, lair: LAIR_POS, width: WIDTH, height: HEIGHT } = layout;
  const x0 = MAZE_ORIGIN.x - 260, base = HEIGHT;
  const peak = LAIR_POS.x - 60;
  return (
    <g className="mountain" pointerEvents="none">
      <path d={`M${x0} ${base} L${x0 + 140} ${base - 150} L${x0 + 200} ${base - 130} L${peak - 90} ${base - 330} L${peak - 40} ${base - 300} L${peak} ${base - 400} L${peak + 60} ${base - 330} L${WIDTH} ${base - 260} L${WIDTH} ${base} Z`} />
      <path d={`M${peak - 14} ${base - 378} L${peak} ${base - 400} L${peak + 16} ${base - 376} L${peak + 4} ${base - 382} Z`} className="snow" />
    </g>
  );
}

function Rune({ cx, cy }: { cx: number; cy: number }) {
  return <path d={`M${cx} ${cy - 7}l6 7l-6 7l-6 -7z M${cx} ${cy - 3}v6`} className="rune" pointerEvents="none" />;
}

/** A player's token: their seat's shape in their seat's colour, with their initial. */
function Token({ x, y, idx, name, current }: { x: number; y: number; idx: number; name: string; current: boolean }) {
  const shape = seatShape(idx);
  return (
    <g className={`token${current ? " current" : ""}`} pointerEvents="none">
      {current && <circle cx={x} cy={y} r={14} className="token-glow" />}
      <path d={seatShapePath(shape, x, y)} fill={seatColor(idx)} />
      <text x={x} y={y + seatTextDy(shape)}>{name.slice(0, 1).toUpperCase()}</text>
    </g>
  );
}

/** A maze tile's corridors: carved channels from the centre to each open side. */
export function TilePaths({ cx, cy, size, mask, ghost }: { cx: number; cy: number; size: number; mask: number; ghost?: boolean }) {
  const h = size / 2;
  // On a turned maze east is up the screen, so every side moves a quarter anticlockwise.
  const turned = useContext(MazeTurned);
  const ends: [number, number, number][] = turned
    ? [[N, -h, 0], [E, 0, -h], [S, h, 0], [W, 0, h]]
    : [[N, 0, -h], [E, h, 0], [S, 0, h], [W, -h, 0]];
  const open = ends.filter(([d]) => mask & d);
  return (
    <g className={`tile-paths${ghost ? " ghost" : ""}`} pointerEvents="none">
      {open.map(([d, dx, dy]) => <line key={`e${d}`} x1={cx} y1={cy} x2={cx + dx} y2={cy + dy} className="carve-edge" />)}
      <circle cx={cx} cy={cy} r={size * 0.19} className="carve-edge" />
      {open.map(([d, dx, dy]) => <line key={`c${d}`} x1={cx} y1={cy} x2={cx + dx} y2={cy + dy} className="carve" />)}
      <circle cx={cx} cy={cy} r={size * 0.15} className="carve" />
    </g>
  );
}

/** A small standalone tile drawing (for the orient / re-turn pickers). */
export function TileIcon({ type, rotation, size = 44, entrySide }: { type: TileType; rotation: number; size?: number; entrySide?: number }) {
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="tile-icon">
      <rect x={0.5} y={0.5} width={size - 1} height={size - 1} rx={3} className="tile" />
      <TilePaths cx={size / 2} cy={size / 2} size={size} mask={openings(type, rotation)} />
      {entrySide !== undefined && <EntryMark side={entrySide} size={size} />}
    </svg>
  );
}

function EntryMark({ side, size }: { side: number; size: number }) {
  const m = size / 2;
  const turned = useContext(MazeTurned);
  const pos: Record<number, [number, number]> = turned
    ? { [N]: [3, m], [E]: [m, 3], [S]: [size - 3, m], [W]: [m, size - 3] }
    : { [N]: [m, 3], [E]: [size - 3, m], [S]: [m, size - 3], [W]: [3, m] };
  const [x, y] = pos[side] ?? [m, m];
  return <circle cx={x} cy={y} r={3} className="entry-mark" />;
}
