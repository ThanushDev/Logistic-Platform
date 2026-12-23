import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
// Resolved at build time by Vite to either the admin or agency entrypoint based
// on VITE_APP_TARGET, so the other target's code is never bundled.
import App from "@app";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>
);
