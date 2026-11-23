import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

if (
  typeof window !== "undefined" &&
  "serviceWorker" in navigator &&
  window.isSecureContext
) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Service worker registration is optional in non-PWA contexts
    });
  });
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
