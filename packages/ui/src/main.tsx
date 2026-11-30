import "./fonts";
import "./styles/tokens.css";
import "./styles/codex.css";
import "./styles/windows.css";
import "./styles/play.css";
import { mountApp } from "./App";

if (typeof document !== "undefined") {
  mountApp(document.getElementById("app"));
}
