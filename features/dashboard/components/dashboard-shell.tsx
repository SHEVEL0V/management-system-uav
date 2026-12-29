"use client";

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Alert,
  AppBar,
  Avatar,
  Box,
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
import Inventory2Outlined from "@mui/icons-material/Inventory2Outlined";
import LibraryBooksOutlined from "@mui/icons-material/LibraryBooksOutlined";
import HistoryOutlined from "@mui/icons-material/HistoryOutlined";
import MenuOutlined from "@mui/icons-material/MenuOutlined";
import LogoutOutlined from "@mui/icons-material/LogoutOutlined";
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlined from "@mui/icons-material/LightModeOutlined";
import { hasPermission } from "@/features/auth/access-control";
import { clearServerSession } from "@/features/auth/server/actions";
import { useColorMode } from "@/features/shared/providers";
import BrandLogo from "@/features/shared/components/brand-logo";
import type { SessionUser } from "@/features/auth/types";

const drawerWidth = 256;

const navigation = [
  {
    label: "Огляд",
    href: "/dashboard",
    icon: DashboardOutlined,
    permission: "dashboard.view",
  },
  {
    label: "БпЛА",
    href: "/dashboard/drones",
    icon: FlightOutlined,
    permission: "drones.view",
  },
  {
    label: "Довідники",
    href: "/dashboard/dictionaries",
    icon: LibraryBooksOutlined,
    permission: "dictionaries.view",
  },
  {
    label: "Склад",
    href: "/dashboard/inventory",
    icon: Inventory2Outlined,
    permission: "inventory.view",
  },
  {
    label: "Ремонти",
    href: "/dashboard/repairs",
    icon: HandymanOutlined,
    permission: "repairs.view",
  },
  {
    label: "Заявки",
    href: "/dashboard/requests",
    icon: AssignmentOutlined,
    permission: "requests.view",
  },
  {
    label: "Історія операцій",
    href: "/dashboard/history",
    icon: HistoryOutlined,
    permission: "history.view",
  },
  {
    label: "Користувачі",
    href: "/dashboard/users",
    icon: PeopleOutlined,
    permission: "users.manage",
  },
] as const;

function NavigationList({
  onNavigate,
  user,
}: {
  onNavigate: () => void;
  user: SessionUser;
}) {
  const pathname = usePathname();

  return (
    <List disablePadding>
      {navigation
        .filter((item) => hasPermission(user, item.permission))
        .map((item) => {
          const Icon = item.icon;
          const selected =
            item.href === "/dashboard"
              ? pathname === item.href
              : pathname.startsWith(item.href);

          return (
            <ListItemButton
              key={item.href}
              component={Link}
              href={item.href}
              selected={selected}
              onClick={onNavigate}
              sx={{
                minHeight: 44,
                px: 1.5,
                mb: 0.5,
                borderRadius: 2,
                color: selected ? "primary.main" : "text.secondary",
                "& .MuiListItemIcon-root": {
                  color: "inherit",
                },
                "&.Mui-selected": {
                  bgcolor: "action.selected",
                  color: "primary.main",
                },
                "&.Mui-selected:hover": {
                  bgcolor: "action.selected",
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 38 }}>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                slotProps={{
                  primary: {
                    sx: {
                      fontSize: 13,
                      fontWeight: selected ? 700 : 550,
                    },
                  },
                }}
              />
            </ListItemButton>
          );
        })}
    </List>
  );
}

function NavigationFallback() {
  return <Box sx={{ height: 224 }} />;
}

function Sidebar({
  onNavigate,
  user,
  onLogout,
}: {
  onNavigate: () => void;
  user: SessionUser;
  onLogout: () => void;
}) {
  const name = user.callsign || user.displayName || user.email || "Адміністратор";
  const initial = name.charAt(0).toLocaleUpperCase("uk");

  return (
    <Box
      sx={{
        height: "100%",
        display: "flex",
        flexDirection: "column",
        px: 2,
        py: 2.5,
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1.25,
          px: 0.75,
          mb: 4.5,
        }}
      >
        <BrandLogo width={40} height={40} />
        <Box>
          <Typography
            sx={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.14em" }}
          >
            AEROSYS
          </Typography>
          <Typography
            color="text.secondary"
            sx={{ mt: 0.25, fontSize: 9, letterSpacing: "0.12em" }}
          >
            FLEET OPERATIONS
          </Typography>
        </Box>
      </Box>

      <Typography
        color="text.secondary"
        sx={{ px: 1.5, mb: 1, fontSize: 10, fontWeight: 700, letterSpacing: "0.12em" }}
      >
        РОБОЧИЙ ПРОСТІР
      </Typography>
      <Suspense fallback={<NavigationFallback />}>
        <NavigationList onNavigate={onNavigate} user={user} />
      </Suspense>

      <Box sx={{ mt: "auto" }}>
        {hasPermission(user, "settings.manage") && (
          <ListItemButton
            component={Link}
            href="/dashboard/settings"
            onClick={onNavigate}
            sx={{
              minHeight: 44,
              px: 1.5,
              mb: 0.5,
              borderRadius: 2,
              color: "text.secondary",
            }}
          >
            <ListItemIcon sx={{ minWidth: 38, color: "inherit" }}>
              <SettingsOutlined fontSize="small" />
            </ListItemIcon>
            <ListItemText
              primary="Налаштування"
              slotProps={{ primary: { sx: { fontSize: 13, fontWeight: 550 } } }}
            />
          </ListItemButton>
        )}

        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            mt: 2,
            pt: 2,
            px: 0.75,
            borderTop: 1,
            borderColor: "divider",
          }}
        >
          <Avatar
            sx={{
              width: 36,
              height: 36,
              bgcolor: "action.selected",
              color: "primary.main",
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            {initial}
          </Avatar>
          <Box sx={{ minWidth: 0, flex: 1 }}>
            <Typography noWrap sx={{ fontSize: 12, fontWeight: 650 }}>
              {name}
            </Typography>
            <Typography color="text.secondary" sx={{ fontSize: 10 }}>
              Обліковий запис
            </Typography>
          </Box>
          <Tooltip title="Вийти">
            <IconButton
              size="small"
              onClick={onLogout}
              aria-label="Вийти з облікового запису"
            >
              <LogoutOutlined fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>
    </Box>
  );
}

export default function DashboardShell({
  children,
  user,
}: Readonly<{ children: ReactNode; user: SessionUser }>) {
  const router = useRouter();
  const { mode, toggleMode } = useColorMode();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLogoutError("");
    try {
      await clearServerSession();
      router.replace("/");
    } catch {
      setLogoutError("Не вдалося завершити сесію. Спробуйте ще раз.");
    }
  }

  const sidebar = (
    <Sidebar
      onNavigate={() => setMobileOpen(false)}
      user={user}
      onLogout={handleLogout}
    />
  );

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
            bgcolor: "background.paper",
          },
        }}
      >
        {sidebar}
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
            bgcolor: "background.paper",
          },
        }}
        open
      >
        {sidebar}
      </Drawer>

      <Box
        component="main"
        sx={{
          minHeight: "100svh",
          minWidth: 0,
          overflowX: "clip",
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
          <Toolbar
            sx={{
              minHeight: { xs: 56, md: 72 },
              px: { xs: 1.5, sm: 2.5, md: 4 },
              justifyContent: "space-between",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
              <IconButton
                sx={{ display: { xs: "inline-flex", md: "none" } }}
                onClick={() => setMobileOpen(true)}
                aria-label="Відкрити меню"
              >
                <MenuOutlined />
              </IconButton>
              <Typography
                color="text.secondary"
                sx={{ fontSize: 12, display: { xs: "none", sm: "block" } }}
              >
                AEROSYS
              </Typography>
              <Typography
                color="text.secondary"
                sx={{ fontSize: 12, display: { xs: "none", sm: "block" } }}
              >
                /
              </Typography>
              <Typography sx={{ fontSize: 13, fontWeight: 650 }}>
                Операційний центр
              </Typography>
            </Box>

            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Tooltip
                title={`Увімкнути ${mode === "dark" ? "світлу" : "темну"} тему`}
              >
                <IconButton
                  onClick={toggleMode}
                  aria-label="Змінити тему"
                  sx={{
                    width: 38,
                    height: 38,
                    border: 1,
                    borderColor: "divider",
                    bgcolor: "background.paper",
                  }}
                >
                  {mode === "dark" ? (
                    <LightModeOutlined fontSize="small" />
                  ) : (
                    <DarkModeOutlined fontSize="small" />
                  )}
                </IconButton>
              </Tooltip>
            </Box>
          </Toolbar>
        </AppBar>

        {logoutError && (
          <Alert severity="error" sx={{ m: 2 }}>
            {logoutError}
          </Alert>
        )}
        {children}
      </Box>
    </Box>
  );
}
