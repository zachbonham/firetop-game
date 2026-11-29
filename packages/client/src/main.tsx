import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { Join } from "./online/Join.js";
import { Lobby } from "./online/Lobby.js";
import { Play } from "./online/Play.js";
import { applyPrefs, loadPrefs } from "./prefs.js";
import "./theme/tokens.css";
import "./styles.css";
import "./settings.css";

/**
 * Routes (no router library: there are only a few pages):
 *   /online              online games: create one, its invite link, your games
 *   /join/<id>#<invite>  the game's invite link: pick a name and hero, take the next open seat
 *   /play/<id>#<seat>    an online game (your own seat's link)
 *   /local             the local hot-seat test board
 *   /                  the test board in dev (npm run dev); the online lobby in production
 */
function Root() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/online" || (path === "/" && import.meta.env.PROD)) {
    document.title = "Firetop – online";
    return <Lobby />;
  }
  if (path.startsWith("/join/")) {
    document.title = "Firetop – join a game";
    return <Join />;
  }
  if (path.startsWith("/play/")) {
    document.title = "Firetop – game";
    return <Play />;
  }
  return <App />;
}

// Text size, high contrast and motion apply before the first paint.
applyPrefs(loadPrefs());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
