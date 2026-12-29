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
            main: mode === "dark" ? "#9db2ff" : "#405de6",
            contrastText: mode === "dark" ? "#0c1225" : "#ffffff",
          },
          background: {
            default: mode === "dark" ? "#0b0f17" : "#f4f6fa",
            paper: mode === "dark" ? "#121824" : "#ffffff",
          },
          text: {
            primary: mode === "dark" ? "#f4f6fb" : "#171c2a",
            secondary: mode === "dark" ? "#9ca7ba" : "#687286",
          },
          divider: mode === "dark" ? "#252d3b" : "#e2e7ef",
        },
        shape: { borderRadius: 16 },
        typography: {
          fontFamily:
            'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
          button: { fontWeight: 650, textTransform: "none" },
        },
        components: {
          MuiTableContainer: {
            styleOverrides: {
              root: {
                maxWidth: "100%",
                overflowX: "auto",
                WebkitOverflowScrolling: "touch",
              },
            },
          },
          MuiTableCell: {
            styleOverrides: {
              root: ({ theme }) => ({
                [theme.breakpoints.down("sm")]: {
                  paddingLeft: theme.spacing(1.25),
                  paddingRight: theme.spacing(1.25),
                  paddingTop: theme.spacing(1),
                  paddingBottom: theme.spacing(1),
                  fontSize: "0.8125rem",
                },
              }),
              head: {
                whiteSpace: "nowrap",
              },
            },
          },
          MuiTabs: {
            styleOverrides: {
              root: {
                maxWidth: "100%",
              },
            },
          },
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
