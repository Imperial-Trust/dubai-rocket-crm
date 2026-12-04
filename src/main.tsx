import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
// Fonts are bundled with the app (no request to Google Fonts). Each file has a unicode-range,
// so a browser downloads only the scripts it needs: Latin for English, Arabic for Arabic.
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-sans-arabic/400.css";
import "@fontsource/ibm-plex-sans-arabic/500.css";
import "@fontsource/ibm-plex-sans-arabic/600.css";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
