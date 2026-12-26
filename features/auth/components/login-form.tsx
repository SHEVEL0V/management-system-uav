"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Container,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Link,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ArrowForward from "@mui/icons-material/ArrowForward";
import DarkModeOutlined from "@mui/icons-material/DarkModeOutlined";
import LightModeOutlined from "@mui/icons-material/LightModeOutlined";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import Google from "@mui/icons-material/Google";
import {
  inMemoryPersistence,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  setPersistence,
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { getFirebaseAuth } from "@/features/auth/client/firebase";
import { createServerSession } from "@/features/auth/server/actions";
import { useColorMode } from "@/features/shared/providers";
import BrandLogo from "@/features/shared/components/brand-logo";

const passwordResetMessage =
  "Якщо обліковий запис із цією адресою існує, інструкції для відновлення надіслано.";
const accessDeniedMessage =
  "Цей обліковий запис не має доступу до панелі керування.";
const sessionErrorMessage =
  "Не вдалося створити захищену сесію. Спробуйте увійти ще раз.";

async function establishServerSession(
  user: User,
  rememberMe: boolean,
): Promise<void> {
  const auth = getFirebaseAuth();

  try {
    const idToken = await user.getIdToken();
    const result = await createServerSession(idToken, rememberMe);
    if ("error" in result) {
      if (result.status === 403) throw new Error(accessDeniedMessage);
      throw new Error(sessionErrorMessage);
    }
  } finally {
    await signOut(auth);
  }
}

function getAuthErrorMessage(error: unknown) {
  if (
    error instanceof Error &&
    error.message.startsWith("Не задано параметри Firebase:")
  ) {
    return error.message;
  }

  if (error instanceof Error && error.message === sessionErrorMessage) {
    return error.message;
  }

  if (error instanceof Error && error.message === accessDeniedMessage) {
    return error.message;
  }

  if (typeof error === "object" && error !== null && "code" in error) {
    switch (error.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Неправильна електронна адреса або пароль.";
      case "auth/too-many-requests":
        return "Забагато спроб входу. Спробуйте пізніше.";
      case "auth/network-request-failed":
        return "Не вдалося з’єднатися. Перевірте підключення до інтернету.";
      case "auth/invalid-email":
        return "Перевірте формат електронної адреси.";
      case "auth/missing-email":
        return "Введіть адресу електронної пошти.";
      case "auth/invalid-api-key":
      case "auth/app-not-authorized":
        return "Перевірте Firebase API key і налаштування вебзастосунку.";
      case "auth/project-not-found":
      case "auth/configuration-not-found":
        return "Firebase Authentication не налаштовано для цього проєкту.";
      case "auth/unauthorized-continue-uri":
      case "auth/invalid-continue-uri":
        return "Домен посилання не дозволений у налаштуваннях Firebase Authentication.";
      case "auth/expired-action-code":
        return "Посилання прострочене. Запросіть нове.";
      case "auth/invalid-action-code":
        return "Посилання недійсне або вже використане. Запросіть нове.";
      case "auth/popup-closed-by-user":
        return "Вікно входу через Google було закрито.";
      case "auth/popup-blocked":
        return "Браузер заблокував вікно входу через Google.";
      case "auth/account-exists-with-different-credential":
        return "Ця адреса вже використовується з іншим способом входу.";
      case "auth/operation-not-allowed":
        return "Вхід через Google не увімкнено для цього проєкту Firebase.";
      case "auth/unauthorized-domain":
        return "Цей домен не дозволено для входу через Google.";
      default: {
        const code =
          typeof error.code === "string" ? ` (${error.code})` : "";
        return `Помилка Firebase Authentication${code}. Спробуйте ще раз або перевірте налаштування Firebase.`;
      }
    }
  }

  return "Не вдалося виконати запит. Спробуйте ще раз.";
}

export default function LoginForm() {
  const router = useRouter();
  const { mode, toggleMode } = useColorMode();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const isDark = mode === "dark";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);

    try {
      const auth = getFirebaseAuth();

      if (resetMode) {
        await sendPasswordResetEmail(auth, email.trim());
        setSuccessMessage(passwordResetMessage);
      } else {
        await setPersistence(auth, inMemoryPersistence);
        const credential = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password,
        );
        await establishServerSession(credential.user, rememberMe);
        router.replace("/dashboard");
      }
    } catch (error) {
      if (
        resetMode &&
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "auth/user-not-found"
      ) {
        setSuccessMessage(passwordResetMessage);
      } else {
        setErrorMessage(getAuthErrorMessage(error));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setErrorMessage("");
    setSuccessMessage("");
    setIsSubmitting(true);

    try {
      const auth = getFirebaseAuth();
      await setPersistence(auth, inMemoryPersistence);
      const credential = await signInWithPopup(
        auth,
        new GoogleAuthProvider(),
      );
      await establishServerSession(credential.user, rememberMe);
      router.replace("/dashboard");
    } catch (error) {
      setErrorMessage(getAuthErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Box
      sx={{
        minHeight: "100svh",
        bgcolor: "background.default",
        color: "text.primary",
        backgroundImage:
          "radial-gradient(ellipse at 50% 40%, color-mix(in srgb, var(--mui-palette-primary-main) 7%, transparent), transparent 55%)",
      }}
    >
      <Container
        maxWidth={false}
        sx={{
          minHeight: "100svh",
          px: { xs: 2.5, sm: 4 },
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Box
          component="header"
          sx={{
            height: { xs: 72, sm: 88 },
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
            <BrandLogo width={40} height={40} />
            <Typography
              sx={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.12em" }}
            >
              AEROSYS
            </Typography>
          </Box>

          <IconButton
            onClick={toggleMode}
            aria-label={`Увімкнути ${isDark ? "світлу" : "темну"} тему`}
            sx={{ border: 1, borderColor: "divider" }}
          >
            {isDark ? (
              <LightModeOutlined fontSize="small" />
            ) : (
              <DarkModeOutlined fontSize="small" />
            )}
          </IconButton>
        </Box>

        <Box
          component="main"
          sx={{
            flex: 1,
            display: "grid",
            placeItems: "center",
            py: { xs: 2, sm: 4 },
          }}
        >
          <Box
            component="section"
            sx={{
              width: "100%",
              maxWidth: 460,
            }}
            aria-labelledby="login-title"
          >
            <Paper
              variant="outlined"
              sx={{
                p: { xs: 2.5, sm: 4 },
                borderRadius: 3.5,
                bgcolor: "background.paper",
                borderColor: "divider",
                boxShadow:
                  mode === "dark"
                    ? "0 24px 80px rgba(0,0,0,0.22)"
                    : "0 24px 80px rgba(29,42,76,0.07)",
              }}
            >
              <Stack spacing={3}>
                <Box>
                  <Chip
                    label="ЗАХИЩЕНИЙ ДОСТУП"
                    size="small"
                    sx={{
                      mb: 2,
                      height: 24,
                      color: "primary.main",
                      bgcolor: "action.hover",
                      "& .MuiChip-label": {
                        px: 1.1,
                        fontSize: 9,
                        fontWeight: 750,
                        letterSpacing: "0.08em",
                      },
                    }}
                  />
                <Typography
                  id="login-title"
                  component="h1"
                  sx={{
                    fontSize: { xs: 32, sm: 38 },
                    lineHeight: 1.15,
                    fontWeight: 750,
                    letterSpacing: "-0.045em",
                  }}
                >
                  {resetMode ? "Відновлення доступу" : "Вхід до системи"}
                </Typography>
                <Typography
                  color="text.secondary"
                  sx={{ mt: 1.25, fontSize: 14, lineHeight: 1.65 }}
                >
                  {resetMode
                    ? "Вкажіть адресу — ми надішлемо посилання для скидання пароля."
                    : "Увійдіть до обліку й технічного обслуговування БПЛА."}
                </Typography>
                </Box>

                <Box component="form" onSubmit={handleSubmit} noValidate>
                <Stack spacing={2}>
                  {errorMessage && (
                    <Alert
                      severity="error"
                      onClose={() => setErrorMessage("")}
                    >
                      {errorMessage}
                    </Alert>
                  )}
                  {successMessage && (
                    <Alert severity="success">{successMessage}</Alert>
                  )}

                  {!resetMode && (
                    <>
                      <Button
                        type="button"
                        variant="outlined"
                        size="large"
                        fullWidth
                        disabled={isSubmitting}
                        startIcon={<Google sx={{ color: "#4285F4" }} />}
                        onClick={handleGoogleSignIn}
                        sx={{
                          minHeight: 50,
                          borderColor: "divider",
                          color: "text.primary",
                          "&:hover": {
                            borderColor: "text.secondary",
                            bgcolor: "action.hover",
                          },
                        }}
                      >
                        Продовжити через Google
                      </Button>
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 1.5,
                          color: "text.secondary",
                        }}
                      >
                        <Box sx={{ height: 1, flex: 1, bgcolor: "divider" }} />
                        <Typography sx={{ fontSize: 12 }}>або пошта</Typography>
                        <Box sx={{ height: 1, flex: 1, bgcolor: "divider" }} />
                      </Box>
                    </>
                  )}

                  <TextField
                    label="Електронна пошта"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="name@company.ua"
                    autoComplete="email"
                    required
                    fullWidth
                    disabled={isSubmitting}
                    slotProps={{
                      htmlInput: { "aria-label": "Електронна пошта" },
                    }}
                  />

                  {!resetMode && (
                    <TextField
                      label="Пароль"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="current-password"
                      required
                      fullWidth
                      disabled={isSubmitting}
                      slotProps={{
                        htmlInput: { "aria-label": "Пароль" },
                        input: {
                          endAdornment: (
                            <InputAdornment position="end">
                              <IconButton
                                aria-label={
                                  showPassword
                                    ? "Приховати пароль"
                                    : "Показати пароль"
                                }
                                onClick={() =>
                                  setShowPassword((visible) => !visible)
                                }
                                edge="end"
                              >
                                {showPassword ? (
                                  <VisibilityOff />
                                ) : (
                                  <Visibility />
                                )}
                              </IconButton>
                            </InputAdornment>
                          ),
                        },
                      }}
                    />
                  )}

                  {!resetMode && (
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={rememberMe}
                            onChange={(event) =>
                              setRememberMe(event.target.checked)
                            }
                            size="small"
                          />
                        }
                        label={
                          <Typography
                            variant="body2"
                            color="text.secondary"
                            sx={{ fontSize: 13 }}
                          >
                            Запам’ятати мене
                          </Typography>
                        }
                      />
                      <Link
                        component="button"
                        type="button"
                        underline="hover"
                        onClick={() => {
                          setErrorMessage("");
                          setSuccessMessage("");
                          setResetMode(true);
                        }}
                        sx={{ fontSize: 13, fontWeight: 700 }}
                      >
                        Забули пароль?
                      </Link>
                    </Box>
                  )}

                  <Button
                    type="submit"
                    variant="contained"
                    size="large"
                    fullWidth
                    disabled={
                      isSubmitting ||
                      !email.trim() ||
                      (!resetMode && !password)
                    }
                    endIcon={
                      isSubmitting ? (
                        <CircularProgress color="inherit" size={18} />
                      ) : (
                        <ArrowForward />
                      )
                    }
                    sx={{ minHeight: 50, mt: 0.5, borderRadius: 2 }}
                  >
                    {isSubmitting
                      ? "Зачекайте…"
                      : resetMode
                        ? "Надіслати посилання"
                        : "Увійти"}
                  </Button>

                  {resetMode && (
                    <Button
                      type="button"
                      color="inherit"
                      onClick={() => {
                        setResetMode(false);
                        setErrorMessage("");
                        setSuccessMessage("");
                      }}
                    >
                      Повернутися до входу
                    </Button>
                  )}
                </Stack>
                </Box>
              </Stack>
            </Paper>
          </Box>
        </Box>

        <Typography
          component="footer"
          color="text.secondary"
          align="center"
          sx={{ py: 2.5, fontSize: 12 }}
        >
          AEROSYS · Система обліку БПЛА
        </Typography>
      </Container>
    </Box>
  );
}
