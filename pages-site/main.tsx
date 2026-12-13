import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../app/globals.css";
import "../app/game-ui.css";
import "../app/garage-ui.css";
import { GameApp } from "../app/game-app";

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <StrictMode>
      <GameApp initialUser={null} />
    </StrictMode>,
  );
}
