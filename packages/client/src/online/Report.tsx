import { useState } from "react";
import { Modal } from "../Modal.js";
import { api } from "./api.js";

/**
 * "Report a problem": sends a note to the server with the game id and how far the game had
 * got (its action count), so the game can be exported and replayed to that point. Nothing
 * secret comes back to the browser.
 */
export function ReportButton({ gameId, token, seq, turn }: { gameId: string; token: string; seq: number; turn: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Report a problem" title="Report a problem">⚑</button>
      {open && <ReportDialog gameId={gameId} token={token} seq={seq} turn={turn} onClose={() => setOpen(false)} />}
    </>
  );
}

function ReportDialog({ gameId, token, seq, turn, onClose }: { gameId: string; token: string; seq: number; turn: number; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [state, setState] = useState<"editing" | "sending" | "sent" | { error: string }>("editing");
  const send = async () => {
    setState("sending");
    try {
      await api.report(gameId, token, note.trim(), seq, `${__GIT_COMMIT__} · ${window.innerWidth}x${window.innerHeight} · ${navigator.userAgent.slice(0, 120)}`);
      setState("sent");
    } catch (e) {
      setState({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  return (
    <Modal className="card-overlay help-overlay" onClose={onClose} labelledBy="report-title">
      <article className="help report">
        <h2 id="report-title">Report a problem</h2>
        {state === "sent" ? (
          <>
            <p role="status">Thanks, it's sent. The report is saved with this game as it was at turn {turn}, so it can be replayed step by step.</p>
            <button className="primary" onClick={onClose} data-autofocus>Close</button>
          </>
        ) : (
          <>
            <p className="hint">
              The report is saved with this game as it is now (turn {turn}), including every move so far, so it can be
              replayed. Say what you did, what you expected, and what happened instead.
            </p>
            <label htmlFor="report-note"><b>What went wrong?</b></label>
            <textarea
              id="report-note" data-autofocus rows={5} maxLength={2000} value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. I attacked Bo and chose key 7, won, but got key 2."
            />
            {typeof state === "object" && <p className="error" role="alert">Couldn't send it: {state.error}</p>}
            <div className="row">
              <button className="primary" onClick={() => void send()} disabled={!note.trim() || state === "sending"}>
                {state === "sending" ? "Sending…" : "Send report"}
              </button>
              <button onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </article>
    </Modal>
  );
}
