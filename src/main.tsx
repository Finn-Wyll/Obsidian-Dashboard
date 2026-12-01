import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { Capture } from "./components/Capture";
import { isTauri } from "./lib/backend";
import "./lib/skins/builtins";
import "./styles/app.css";
import "./styles/editor.css";
import "./styles/lists.css";
import "./styles/dashboard.css";
import "./styles/mobile.css";
import "./styles/iphone.css";
import "./styles/capture.css";
import "./styles/templates.css";
import "./styles/databases.css";
import "./styles/skins/redline.css";
import "./styles/skins/levelup.css";
import "./styles/skins/glam.css";

if (isTauri) document.documentElement.classList.add("native");

// The Mac's floating Quick note panel loads the same page at #capture.
const capture = location.hash === "#capture";
createRoot(document.getElementById("root")!).render(<StrictMode>{capture ? <Capture /> : <App />}</StrictMode>);
