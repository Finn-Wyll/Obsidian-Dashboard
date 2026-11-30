import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { isTauri } from "./lib/backend";
import "./lib/skins/builtins";
import "./styles/app.css";
import "./styles/editor.css";
import "./styles/lists.css";
import "./styles/dashboard.css";
import "./styles/mobile.css";
import "./styles/skins/redline.css";
import "./styles/skins/levelup.css";
import "./styles/skins/glam.css";
import "./styles/skins/intoplace.css";

if (isTauri) document.documentElement.classList.add("native");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
