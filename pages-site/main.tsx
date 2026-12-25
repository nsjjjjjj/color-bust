import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../app/globals.css";
import "../app/sizes.css";
import "../app/game-ui.css";
import "../app/reward.css";
import "../app/cards.css";
import "../app/card-finish.css";
import "../app/route.css";
import "../app/lobby.css";
import "../app/result.css";
import "../app/juice.css";
import "../app/compact.css";
import "../app/reactor.css";
import "../app/reactor-play.css";
import "../app/deck-select.css";
import "../app/guide.css";
import "../app/piles.css";
import "../app/pc.css";
import "../app/shop.css";
import "../app/held.css";
import "../app/frame.css";
import "../app/account.css";
import "../app/collection.css";
import "../app/motion.css";
import "../app/gauge.css";
import "../app/rarity.css";
import { GameApp } from "../app/game-app";

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <StrictMode>
      <GameApp />
    </StrictMode>,
  );
}
