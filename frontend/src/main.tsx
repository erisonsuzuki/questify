import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/700.css";
import "@fontsource/fraunces/600.css";
import "./brand/tokens.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { App } from "./App";
import { registerWorker } from "./pwa";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode><App /></React.StrictMode>
);
void registerWorker();
