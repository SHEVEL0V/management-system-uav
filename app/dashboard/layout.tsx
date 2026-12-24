"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AppBar,
  Avatar,
  Box,
  CircularProgress,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Tooltip,
  Typography,
} from "@mui/material";
import DashboardOutlined from "@mui/icons-material/DashboardOutlined";
import FlightOutlined from "@mui/icons-material/FlightOutlined";
import HandymanOutlined from "@mui/icons-material/HandymanOutlined";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import PeopleOutlined from "@mui/icons-material/PeopleOutlined";
import SettingsOutlined from "@mui/icons-material/SettingsOutlined";
import MenuOutlined from "@mui/icons-material/MenuOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlined from "@mui/icons-material/LightModeOutlined";
import FlightTakeoff from "@mui/icons-material/FlightTakeoff";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { getFirebaseAuth } from "@/lib/firebase";
import { useColorMode } from "@/app/providers";

const drawerWidth = 248;

const navigation = [
  { label: "Огляд", href: "/dashboard", icon: DashboardOutlined },
  { label: "БПЛА", href: "/dashboard/drones", icon: FlightOutlined },
  { label: "Ремонти", href: "/dashboard/repairs", icon: HandymanOutlined },
  { label: "Заявки", href: "/dashboard/requests", icon: AssignmentOutlined },
  { label: "Користувачі", href: "/dashboard/users", icon: PeopleOutlined },
];

export default function DashboardLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const router = useRouter();
  const { mode, toggleMode } = useColorMode();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(getFirebaseAuth(), (user) => {
      if (!user) {
        router.replace("/");
        return;
      }
      setAuthorized(true);
    });

    return unsubscribe;
  }, [router]);

  async function handleLogout() {
    await signOut(getFirebaseAuth());
    router.replace("/");
  }

  const drawer = (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        px: 1.5,
        py: 2,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, px: 1, mb: 3 }}>
        <Box
          sx={{
            width: 40,
            height: 40,
            display: "grid",
            placeItems: "center",
            borderRadius: 2,
            bgcolor: "primary.main",
            color: "primary.contrastText",
          }}
        >
          <FlightTakeoff />
        </Box>
        <Typography sx={{ fontWeight: 800, letterSpacing: "0.12em" }}>
          AEROSYS
        </Typography>
      </Box>

      <List sx={{ px: 0 }}>
        {navigation.map((item) => {
          const Icon = item.icon;
          return (
            <ListItemButton
              key={item.href}
              component={Link}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              sx={{ borderRadius: 2, mb: 0.5 }}
            >
              <ListItemIcon sx={{ minWidth: 42 }}>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                slotProps={{
                  primary: { sx: { fontSize: 14, fontWeight: 650 } },
                }}
              />
            </ListItemButton>
          );
        })}
      </List>

      <Box sx={{ mt: "auto" }}>
        <ListItemButton
          component={Link}
          href="/dashboard/settings"
          onClick={() => setMobileOpen(false)}
          sx={{ borderRadius: 2, mb: 0.5 }}
        >
          <ListItemIcon sx={{ minWidth: 42 }}>
            <SettingsOutlined fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary="Налаштування"
            slotProps={{ primary: { sx: { fontSize: 14, fontWeight: 650 } } }}
          />
        </ListItemButton>
        <ListItemButton onClick={handleLogout} sx={{ borderRadius: 2 }}>
          <ListItemIcon sx={{ minWidth: 42 }}>
            <LogoutOutlined fontSize="small" />
          </ListItemIcon>
          <ListItemText
            primary="Вийти"
            slotProps={{ primary: { sx: { fontSize: 14, fontWeight: 650 } } }}
          />
        </ListItemButton>
      </Box>
    </Box>
  );

  if (!authorized) {
    return (
      <Box
        sx={{
          minHeight: "100svh",
          display: "grid",
          placeItems: "center",
          bgcolor: "background.default",
        }}
      >
        <CircularProgress size={28} />
      </Box>
    );
  }

  return (
    <Box sx={{ minHeight: "100svh", bgcolor: "background.default" }}>
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: "block", md: "none" },
          "& .MuiDrawer-paper": {
            width: drawerWidth,
            boxSizing: "border-box",
          },
        }}
      >
        {drawer}
      </Drawer>

      <Drawer
        variant="permanent"
        sx={{
          display: { xs: "none", md: "block" },
          "& .MuiDrawer-paper": {
            width: drawerWidth,
            boxSizing: "border-box",
            borderRight: 1,
            borderColor: "divider",
          },
        }}
        open
      >
        {drawer}
      </Drawer>

      <Box
        component="main"
        sx={{
          minHeight: "100svh",
          ml: { md: `${drawerWidth}px` },
        }}
      >
        <AppBar
          position="sticky"
          elevation={0}
          sx={{
            bgcolor: "background.default",
            color: "text.primary",
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <Toolbar sx={{ justifyContent: "space-between" }}>
            <IconButton
              sx={{ display: { xs: "inline-flex", md: "none" } }}
              onClick={() => setMobileOpen(true)}
              aria-label="Відкрити меню"
            >
              <MenuOutlined />
            </IconButton>
            <Typography sx={{ display: { xs: "none", md: "block" } }}>
              Робочий простір
            </Typography>

            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Tooltip
                title={`Увімкнути ${mode === "dark" ? "світлу" : "темну"} тему`}
              >
                <IconButton
                  onClick={toggleMode}
                  sx={{ border: 1, borderColor: "divider" }}
                >
                  {mode === "dark" ? (
                    <LightModeOutlined fontSize="small" />
                  ) : (
                    <DarkModeOutlined fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
              <Avatar sx={{ width: 36, height: 36 }}>А</Avatar>
            </Box>
          </Toolbar>
        </AppBar>

        {children}
      </Box>
    </Box>
  );
}
