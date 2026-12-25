import "katex/dist/katex.min.css";
import "./styles/tokens.css";
import "./styles/layout.css";
import "./styles/components.css";
import { boot } from "./app.js";

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", boot);
} else {
  boot();
}
