import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.js";
import { applySkin, skinById } from "./skins/apply.js";
import "./styles.css";

// Skin is data, applied before first paint so there's no flash. Ledger is the launch default;
// a skin switcher (or preset) can call applySkin again at runtime.
applySkin(skinById("ledger"), "light");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
