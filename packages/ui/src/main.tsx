import { render } from "preact";
import { GUILDMARK_VERSION } from "@guildmark/core";

export function App() {
  return <div data-version={GUILDMARK_VERSION}>Guildmark {GUILDMARK_VERSION}</div>;
}

export function mountApp(root: HTMLElement | null): void {
  if (!root) return;
  render(<App />, root);
}

if (typeof document !== "undefined") {
  mountApp(document.getElementById("app"));
}
