import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import BootScreen from "./components/BootScreen";
import { ThemeProvider } from "./context/ThemeContext";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <BootScreen>
        <App />
      </BootScreen>
    </ThemeProvider>
  </StrictMode>
);
