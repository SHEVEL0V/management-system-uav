"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import { accessRoles, type AccessRole } from "@/features/auth/access-control";
import {
  getUsersPage,
  updateUserRole,
} from "@/features/users/server/actions";

type ManagedUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  disabled: boolean;
  role: AccessRole | null;
};

type RoleSelection = AccessRole | "none";

const roleLabels: Record<RoleSelection, string> = {
  admin: "Адміністратор",
  operator: "Оператор",
  viewer: "Переглядач",
  none: "Немає доступу",
};

function isRoleSelection(value: string): value is RoleSelection {
  return value === "none" || accessRoles.some((role) => role === value);
}

export default function UsersManager({
  currentUid,
}: {
  currentUid: string;
}) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [pageToken, setPageToken] = useState<string | null>(null);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [previousTokens, setPreviousTokens] = useState<(string | null)[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const loadUsers = useCallback(async (token?: string | null) => {
    setIsLoading(true);
    setErrorMessage("");

    try {
      const result = await getUsersPage(token);
      if ("error" in result) throw new Error(result.error);

      setUsers(result.users);
      setNextPageToken(result.nextPageToken);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося завантажити користувачів.",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    getUsersPage()
      .then((result) => {
        if (!active) return;
        if ("error" in result) throw new Error(result.error);
        setUsers(result.users);
        setNextPageToken(result.nextPageToken);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Не вдалося завантажити користувачів.",
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleRoleChange(
    uid: string,
    event: SelectChangeEvent<string>,
  ) {
    const role = event.target.value;
    if (!isRoleSelection(role)) return;

    setUpdatingUid(uid);
    setErrorMessage("");
    setSuccessMessage("");

    try {
      const result = await updateUserRole({ uid, role });
      if (result.error) {
        throw new Error(result.error || "Не вдалося змінити права доступу.");
      }

      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.uid === uid
            ? { ...user, role: role === "none" ? null : role }
            : user,
        ),
      );
      setSuccessMessage(
        "Права доступу оновлено. Користувачу потрібно увійти повторно.",
      );
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Не вдалося змінити права доступу.";
      await loadUsers(pageToken);
      setErrorMessage(message);
    } finally {
      setUpdatingUid(null);
    }
  }

  async function goToNextPage() {
    if (!nextPageToken) return;
    setPreviousTokens((tokens) => [...tokens, pageToken]);
    setPageToken(nextPageToken);
    await loadUsers(nextPageToken);
  }

  async function goToPreviousPage() {
    if (previousTokens.length === 0) return;
    const previousToken = previousTokens[previousTokens.length - 1];
    setPreviousTokens((tokens) => tokens.slice(0, -1));
    setPageToken(previousToken);
    await loadUsers(previousToken);
  }

  return (
    <Box
      component="section"
      sx={{
        width: "100%",
        maxWidth: 1600,
        mx: "auto",
        px: { xs: 2.5, md: 4, xl: 5 },
        py: { xs: 3, md: 4.5 },
      }}
    >
      <Typography
        color="primary.main"
        sx={{ mb: 1, fontSize: 10, fontWeight: 750, letterSpacing: "0.14em" }}
      >
        КЕРУВАННЯ ДОСТУПОМ
      </Typography>
      <Typography
        component="h1"
        sx={{ fontSize: { xs: 30, md: 36 }, fontWeight: 750 }}
      >
        Користувачі
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3, fontSize: 14 }}>
        Адміністратор керує всіма розділами й правами; оператор редагує БПЛА,
        ремонти та заявки; переглядач має лише читання цих розділів. Акаунти без
        ролі не мають доступу до dashboard.
      </Typography>

      <Stack spacing={2}>
        {errorMessage && (
          <Alert severity="error" onClose={() => setErrorMessage("")}>
            {errorMessage}
          </Alert>
        )}
        {successMessage && (
          <Alert severity="success" onClose={() => setSuccessMessage("")}>
            {successMessage}
          </Alert>
        )}

        <TableContainer component={Paper} variant="outlined">
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Користувач</TableCell>
                <TableCell>Статус</TableCell>
                <TableCell sx={{ minWidth: 220 }}>Роль</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {users.map((user) => {
                const isCurrentUser = user.uid === currentUid;
                const isUpdating = updatingUid === user.uid;

                return (
                  <TableRow key={user.uid} hover>
                    <TableCell>
                      <Typography sx={{ fontWeight: 600 }}>
                        {user.displayName || user.email || user.uid}
                      </Typography>
                      {user.email && user.displayName && (
                        <Typography color="text.secondary" variant="body2">
                          {user.email}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      {user.disabled ? "Вимкнений" : "Активний"}
                    </TableCell>
                    <TableCell>
                      <Select
                        size="small"
                        fullWidth
                        value={user.role ?? "none"}
                        onChange={(event) =>
                          void handleRoleChange(user.uid, event)
                        }
                        disabled={isCurrentUser || isUpdating}
                        inputProps={{
                          "aria-label": `Роль користувача ${user.email ?? user.uid}`,
                        }}
                      >
                        <MenuItem value="none">{roleLabels.none}</MenuItem>
                        <MenuItem value="viewer">{roleLabels.viewer}</MenuItem>
                        <MenuItem value="operator">
                          {roleLabels.operator}
                        </MenuItem>
                        <MenuItem value="admin">{roleLabels.admin}</MenuItem>
                      </Select>
                      {isUpdating && (
                        <CircularProgress size={16} sx={{ ml: 1 }} />
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!isLoading && users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} align="center">
                    Користувачів не знайдено.
                  </TableCell>
                </TableRow>
              )}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={3} align="center">
                    <CircularProgress size={24} />
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <Stack
          direction="row"
          spacing={1}
          sx={{ justifyContent: "flex-end" }}
        >
          <Button
            disabled={previousTokens.length === 0 || isLoading}
            onClick={() => void goToPreviousPage()}
          >
            Назад
          </Button>
          <Button
            disabled={!nextPageToken || isLoading}
            onClick={() => void goToNextPage()}
          >
            Далі
          </Button>
        </Stack>
      </Stack>
    </Box>
  );
}
