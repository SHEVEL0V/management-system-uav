"use client";

import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import type { PaletteMode } from "@mui/material";
import { createTheme, CssBaseline, ThemeProvider } from "@mui/material";

type ColorModeContextValue = {
  mode: PaletteMode;
  toggleMode: () => void;
};

const ColorModeContext = createContext<ColorModeContextValue | null>(null);

function subscribeToColorMode(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("aerosys-color-mode-change", callback);

  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("aerosys-color-mode-change", callback);
  };
}

function getColorModeSnapshot(): PaletteMode {
  return window.localStorage.getItem("aerosys-color-mode") === "light"
    ? "light"
    : "dark";
}

function getServerColorModeSnapshot(): PaletteMode {
  return "dark";
}

export function useColorMode() {
  const context = useContext(ColorModeContext);

  if (!context) {
    throw new Error("useColorMode must be used within AppProviders.");
  }

  return context;
}

export default function AppProviders({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const mode = useSyncExternalStore(
    subscribeToColorMode,
    getColorModeSnapshot,
    getServerColorModeSnapshot,
  );

  const theme = useMemo(
    () =>
      createTheme({
        cssVariables: true,
        palette: {
          mode,
          primary: {
            main: mode === "dark" ? "#8fa8ff" : "#3155c9",
            contrastText: mode === "dark" ? "#11152a" : "#ffffff",
          },
          background: {
            default: mode === "dark" ? "#0d1017" : "#f5f6f8",
            paper: mode === "dark" ? "#171b24" : "#ffffff",
          },
          text: {
            primary: mode === "dark" ? "#f1f3f8" : "#171a21",
            secondary: mode === "dark" ? "#9da6b8" : "#697184",
          },
          divider: mode === "dark" ? "#2a3040" : "#dde1e8",
        },
        shape: { borderRadius: 12 },
        typography: {
          fontFamily:
            'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
          button: { fontWeight: 700 },
        },
      }),
    [mode],
  );

  const colorMode = useMemo(
    () => ({
      mode,
      toggleMode: () => {
        const nextMode = mode === "dark" ? "light" : "dark";
        window.localStorage.setItem("aerosys-color-mode", nextMode);
        window.dispatchEvent(new Event("aerosys-color-mode-change"));
      },
    }),
    [mode],
  );

  return (
    <ColorModeContext.Provider value={colorMode}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </ThemeProvider>
    </ColorModeContext.Provider>
  );
}
