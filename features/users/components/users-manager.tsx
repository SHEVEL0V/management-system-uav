"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  FormGroup,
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
  TextField,
  Typography,
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import {
  accessRoles,
  availableSections,
  menuSections,
  type AccessRole,
  type MenuSection,
} from "@/features/auth/access-control";
import {
  getUsersPage,
  updateUserCallsign,
  updateUserRole,
  updateUserSections,
} from "@/features/users/server/actions";

type ManagedUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  callsign: string | null;
  disabled: boolean;
  role: AccessRole | null;
  allowedSections: MenuSection[] | null;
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
  const [selectedUser, setSelectedUser] = useState<ManagedUser | null>(null);
  const [selectedSections, setSelectedSections] = useState<MenuSection[]>([]);
  const [callsignUser, setCallsignUser] = useState<ManagedUser | null>(null);
  const [callsignDraft, setCallsignDraft] = useState("");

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
      if (result.status === "unchanged") {
        await loadUsers(pageToken);
        return;
      }

      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.uid === uid
            ? {
                ...user,
                role: role === "none" ? null : role,
                allowedSections:
                  role === "none" || user.allowedSections === null
                    ? null
                    : user.allowedSections.filter((section) =>
                        availableSections(role).includes(section),
                      ),
              }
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

  function openSections(user: ManagedUser) {
    if (!user.role) return;
    const available = availableSections(user.role);
    setSelectedSections(
      user.allowedSections === null
        ? available
        : user.allowedSections.filter((section) => available.includes(section)),
    );
    setSelectedUser(user);
  }

  async function saveSections() {
    if (!selectedUser) return;
    const uid = selectedUser.uid;
    setUpdatingUid(uid);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const result = await updateUserSections({ uid, sections: selectedSections });
      if (result.error) throw new Error(result.error);
      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.uid === uid ? { ...user, allowedSections: selectedSections } : user,
        ),
      );
      setSelectedUser(null);
      setSuccessMessage("Доступ до розділів оновлено. Користувачу потрібно увійти повторно.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не вдалося змінити доступ до розділів.";
      setSelectedUser(null);
      await loadUsers(pageToken);
      setErrorMessage(message);
    } finally {
      setUpdatingUid(null);
    }
  }

  function openCallsign(user: ManagedUser) {
    setCallsignUser(user);
    setCallsignDraft(user.callsign ?? "");
  }

  async function saveCallsign() {
    if (!callsignUser) return;
    const uid = callsignUser.uid;
    setUpdatingUid(uid);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const result = await updateUserCallsign({ uid, callsign: callsignDraft });
      if (result.error) throw new Error(result.error);
      setUsers((currentUsers) =>
        currentUsers.map((user) =>
          user.uid === uid
            ? { ...user, callsign: result.callsign ?? null }
            : user,
        ),
      );
      setCallsignUser(null);
      setSuccessMessage("Позивний оновлено.");
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Не вдалося оновити позивний.",
      );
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

  const selectableSections = selectedUser?.role
    ? availableSections(selectedUser.role)
    : [];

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
      <Box sx={{ display: { xs: "none", md: "block" } }}>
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
          Адміністратор керує правами; оператор редагує БпЛА,
          ремонти та заявки; переглядач має лише читання цих розділів. Акаунти без
          ролі не мають доступу до dashboard. Доступ до розділів можна обмежити
          окремо для інших користувачів у межах їхніх ролей.
        </Typography>
      </Box>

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

        <TableContainer
          component={Paper}
          variant="outlined"
          sx={{ maxHeight: "65vh" }}
        >
          <Table stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Користувач</TableCell>
                <TableCell>Позивний</TableCell>
                <TableCell>Статус</TableCell>
                <TableCell sx={{ minWidth: 220 }}>Роль</TableCell>
                <TableCell>Розділи</TableCell>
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
                      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                        <Typography sx={{ fontWeight: user.callsign ? 600 : 400 }}>
                          {user.callsign || "—"}
                        </Typography>
                        <Button
                          size="small"
                          onClick={() => openCallsign(user)}
                          disabled={isUpdating}
                          aria-label={`Змінити позивний ${user.email ?? user.uid}`}
                        >
                          Змінити
                        </Button>
                      </Stack>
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
                    <TableCell>
                      <Button
                        onClick={() => openSections(user)}
                        disabled={!user.role || isCurrentUser || isUpdating}
                        aria-label={`Налаштувати розділи користувача ${user.email ?? user.uid}`}
                      >
                        Налаштувати
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {!isLoading && users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
                    Користувачів не знайдено.
                  </TableCell>
                </TableRow>
              )}
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={5} align="center">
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
      <Dialog
        open={selectedUser !== null}
        onClose={() => {
          if (!updatingUid) setSelectedUser(null);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Доступ до розділів</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {selectedUser?.displayName || selectedUser?.email || selectedUser?.uid}.
            Огляд доступний завжди; керування користувачами залишається доступним
            адміністраторам. Права редагування визначаються роллю.
          </DialogContentText>
          <FormGroup sx={{ mt: 1 }}>
            {menuSections
              .filter((section) => selectableSections.includes(section.id))
              .map((section) => (
                <FormControlLabel
                  key={section.id}
                  control={
                    <Checkbox
                      checked={selectedSections.includes(section.id)}
                      disabled={updatingUid !== null}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setSelectedSections((current) =>
                          checked
                            ? [...current, section.id]
                            : current.filter((id) => id !== section.id),
                        );
                      }}
                    />
                  }
                  label={section.label}
                />
              ))}
          </FormGroup>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedUser(null)} disabled={updatingUid !== null}>
            Скасувати
          </Button>
          <Button onClick={() => void saveSections()} disabled={updatingUid !== null} variant="contained">
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog
        open={callsignUser !== null}
        onClose={() => {
          if (!updatingUid) setCallsignUser(null);
        }}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Позивний користувача</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ mb: 2 }}>
            {callsignUser?.displayName || callsignUser?.email || callsignUser?.uid}.
            Позивний відображається в історії ремонтів, складських рухів і заявок.
          </DialogContentText>
          <TextField
            autoFocus
            fullWidth
            label="Позивний"
            value={callsignDraft}
            onChange={(event) => setCallsignDraft(event.target.value)}
            slotProps={{ htmlInput: { maxLength: 64 } }}
            disabled={updatingUid !== null}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCallsignUser(null)} disabled={updatingUid !== null}>
            Скасувати
          </Button>
          <Button onClick={() => void saveCallsign()} disabled={updatingUid !== null} variant="contained">
            Зберегти
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
