"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Paper,
  Slider,
  Stack,
  Typography,
} from "@mui/material";
import CloseOutlined from "@mui/icons-material/CloseOutlined";
import CenterFocusStrongOutlined from "@mui/icons-material/CenterFocusStrongOutlined";
import PhotoCameraOutlined from "@mui/icons-material/PhotoCameraOutlined";
import TuneOutlined from "@mui/icons-material/TuneOutlined";
import RefreshOutlined from "@mui/icons-material/RefreshOutlined";
import FlashlightOnOutlined from "@mui/icons-material/FlashlightOnOutlined";
import FlashlightOffOutlined from "@mui/icons-material/FlashlightOffOutlined";

type ExtendedCapabilities = MediaTrackCapabilities & {
  focusMode?: string[];
  torch?: boolean;
  zoom?: { min: number; max: number; step?: number };
};

type ExtendedConstraintSet = MediaTrackConstraintSet & {
  focusMode?: string;
  torch?: boolean;
  zoom?: number;
};

let readerConfigured = false;

async function loadBarcodeReader() {
  const reader = await import("zxing-wasm/reader");
  if (!readerConfigured) {
    readerConfigured = true;
    reader.prepareZXingModule({
      overrides: {
        locateFile: (path, prefix) =>
          path.endsWith(".wasm") ? `/zxing/${path}` : prefix + path,
      },
    });
  }
  return reader;
}

export default function BarcodeScanner({
  onDetected,
}: {
  onDetected: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [focusMessage, setFocusMessage] = useState("");
  const [videoMounted, setVideoMounted] = useState(false);
  const [restartKey, setRestartKey] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [zoomRange, setZoomRange] = useState<{
    min: number;
    max: number;
    step: number;
  } | null>(null);
  const [zoomValue, setZoomValue] = useState(1);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectedRef = useRef(onDetected);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const scanInProgressRef = useRef(false);

  const handleVideoRef = (node: HTMLVideoElement | null) => {
    videoRef.current = node;
    setVideoMounted(node !== null);
  };

  function getVideoTrack(): MediaStreamTrack | null {
    return streamRef.current?.getVideoTracks()[0] ?? null;
  }

  async function applyTrackFocus(track: MediaStreamTrack) {
    if (typeof track.getCapabilities !== "function") return false;
    const caps = track.getCapabilities() as ExtendedCapabilities;
    const modes = caps.focusMode ?? [];
    if (modes.includes("single-shot")) {
      try {
        await track.applyConstraints({
          advanced: [{ focusMode: "single-shot" } as ExtendedConstraintSet],
        });
      } catch {
        // Ignore unsupported single-shot constraint
      }
    }
    if (modes.includes("continuous")) {
      try {
        await track.applyConstraints({
          advanced: [{ focusMode: "continuous" } as ExtendedConstraintSet],
        });
        return true;
      } catch {
        // Ignore unsupported continuous constraint
      }
    }
    return modes.includes("single-shot");
  }

  async function handleRefocus() {
    setFocusMessage("");
    const track = getVideoTrack();
    if (!track) return;
    const applied = await applyTrackFocus(track);
    if (applied) {
      setFocusMessage("Фокус оновлено.");
      window.setTimeout(() => setFocusMessage(""), 1500);
      return;
    }
    // Fallback for browsers (e.g. iOS Safari) without focusMode API
    setFocusMessage("Перезапуск камери для фокусування…");
    setRestartKey((current) => current + 1);
  }

  async function handleToggleTorch() {
    const track = getVideoTrack();
    if (!track) return;
    const next = !torchEnabled;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as ExtendedConstraintSet],
      });
      setTorchEnabled(next);
    } catch {
      setErrorMessage("Не вдалося перемкнути ліхтарик.");
    }
  }

  async function handleZoomChange(nextZoom: number) {
    setZoomValue(nextZoom);
    const track = getVideoTrack();
    if (!track) return;
    try {
      await track.applyConstraints({
        advanced: [{ zoom: nextZoom } as ExtendedConstraintSet],
      });
    } catch {
      // Ignore zoom errors on unsupported devices
    }
  }

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open || !videoMounted) return;
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let decoderErrorShown = false;

    async function startScanner() {
      if (
        !window.isSecureContext &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1"
      ) {
        setErrorMessage(
          "Сканер камери працює лише через захищене з'єднання HTTPS.",
        );
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMessage(
          "Камера недоступна в цьому браузері. Спробуйте фото або введіть номер вручну.",
        );
        return;
      }

      try {
        const [{ readBarcodes }, stream] = await Promise.all([
          loadBarcodeReader(),
          navigator.mediaDevices
            .getUserMedia({
              video: {
                facingMode: { ideal: "environment" },
                width: { ideal: 1280 },
                height: { ideal: 720 },
              },
              audio: false,
            })
            .catch(() =>
              navigator.mediaDevices.getUserMedia({
                video: { facingMode: "environment" },
                audio: false,
              }),
            ),
        ]);
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const activeVideo = videoRef.current;
        if (!activeVideo) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities() as ExtendedCapabilities;
          setTorchSupported(caps.torch === true);
          setTorchEnabled(false);
          if (caps.zoom && caps.zoom.max > caps.zoom.min) {
            setZoomRange({
              min: caps.zoom.min,
              max: caps.zoom.max,
              step: caps.zoom.step ?? 0.1,
            });
            const settings = track.getSettings() as MediaTrackSettings & {
              zoom?: number;
            };
            setZoomValue(
              typeof settings.zoom === "number"
                ? settings.zoom
                : caps.zoom.min,
            );
          } else {
            setZoomRange(null);
          }
          if (caps.focusMode?.includes("continuous")) {
            void track
              .applyConstraints({
                advanced: [
                  { focusMode: "continuous" } as ExtendedConstraintSet,
                ],
              })
              .catch(() => undefined);
          }
        } else {
          setTorchSupported(false);
          setTorchEnabled(false);
          setZoomRange(null);
        }
        setFocusMessage("");
        activeVideo.muted = true;
        activeVideo.playsInline = true;
        activeVideo.setAttribute("playsinline", "true");
        activeVideo.setAttribute("webkit-playsinline", "true");
        activeVideo.srcObject = stream;
        await activeVideo.play();

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) {
          setErrorMessage(
            "Не вдалося ініціалізувати обробку кадру. Використайте фото.",
          );
          return;
        }

        let lastScanAt = 0;

        const scanFrame = (timestamp: number) => {
          if (cancelled) return;
          animationFrameRef.current = requestAnimationFrame(scanFrame);
          const currentVideo = videoRef.current;
          if (
            !currentVideo ||
            scanInProgressRef.current ||
            timestamp - lastScanAt < 250 ||
            currentVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
            currentVideo.videoWidth === 0 ||
            currentVideo.videoHeight === 0
          ) {
            return;
          }

          lastScanAt = timestamp;
          scanInProgressRef.current = true;

          const maxWidth = 960;
          const scale =
            currentVideo.videoWidth > maxWidth
              ? maxWidth / currentVideo.videoWidth
              : 1;
          canvas.width = Math.max(1, Math.round(currentVideo.videoWidth * scale));
          canvas.height = Math.max(
            1,
            Math.round(currentVideo.videoHeight * scale),
          );
          context.drawImage(currentVideo, 0, 0, canvas.width, canvas.height);

          void readBarcodes(
            context.getImageData(0, 0, canvas.width, canvas.height),
            {
              formats: ["AllReadable"],
              maxNumberOfSymbols: 1,
              tryHarder: true,
              tryRotate: true,
            },
          )
            .then((results) => {
              const value = results[0]?.text.trim();
              if (value && !cancelled) {
                onDetectedRef.current(value);
                setOpen(false);
              }
            })
            .catch(() => {
              if (!cancelled && !decoderErrorShown) {
                decoderErrorShown = true;
                setErrorMessage(
                  "Не вдалося завантажити модуль розпізнавання. Спробуйте сканування з фото.",
                );
              }
            })
            .finally(() => {
              scanInProgressRef.current = false;
            });
        };

        animationFrameRef.current = requestAnimationFrame(scanFrame);
      } catch (error) {
        if (cancelled) return;
        const message =
          error instanceof Error ? error.message : String(error ?? "");
        setErrorMessage(
          /permission|denied|notallowed/i.test(message)
            ? "Надайте браузеру дозвіл на камеру, щоб сканувати штрихкод."
            : "Не вдалося запустити камеру. Перевірте доступність камери або використайте фото.",
        );
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      video.pause();
      video.srcObject = null;
    };
  }, [open, videoMounted, restartKey]);

  async function scanPhoto(file: File) {
    setErrorMessage("");
    try {
      const { readBarcodes } = await loadBarcodeReader();
      const results = await readBarcodes(file, {
        formats: ["AllReadable"],
        maxNumberOfSymbols: 1,
        tryHarder: true,
        tryRotate: true,
      });
      const value = results[0]?.text.trim();
      if (!value) throw new Error("Штрихкод не розпізнано.");
      onDetectedRef.current(value);
      setOpen(false);
    } catch {
      setErrorMessage(
        "Не вдалося розпізнати штрихкод на фото. Спробуйте чіткіше зображення.",
      );
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outlined"
        onClick={() => {
          setErrorMessage("");
          setOpen(true);
        }}
      >
        Сканувати штрихкод
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        fullWidth
        maxWidth="sm"
        slotProps={{
          paper: {
            sx: {
              m: { xs: 1, sm: 2 },
              width: { xs: "calc(100% - 16px)", sm: "100%" },
              maxWidth: { xs: "calc(100% - 16px)", sm: 520 },
              borderRadius: 3,
              overflow: "hidden",
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 1,
            px: { xs: 2, sm: 3 },
            py: { xs: 1.25, sm: 2 },
            fontSize: { xs: 17, sm: 20 },
            fontWeight: 700,
          }}
        >
          <span>Сканування коду</span>
          <IconButton
            aria-label="Закрити сканер"
            onClick={() => setOpen(false)}
            sx={{ width: 42, height: 42, mr: -1 }}
          >
            <CloseOutlined />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ px: { xs: 1.5, sm: 3 }, pb: 1.5, pt: 0 }}>
          {errorMessage && (
            <Alert severity="warning" sx={{ mb: 1.5 }}>
              {errorMessage}
            </Alert>
          )}
          <Box
            onClick={() => void handleRefocus()}
            sx={{
              position: "relative",
              width: "100%",
              height: { xs: "min(50vh, 380px)", sm: 340 },
              minHeight: 260,
              borderRadius: 2.5,
              overflow: "hidden",
              bgcolor: "common.black",
              cursor: "pointer",
              touchAction: "manipulation",
            }}
          >
            <video
              ref={handleVideoRef}
              autoPlay
              muted
              playsInline
              style={{
                display: "block",
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />

            {/* Aiming reticle overlay */}
            <Box
              aria-hidden="true"
              sx={{
                position: "absolute",
                inset: 0,
                display: "grid",
                placeItems: "center",
                pointerEvents: "none",
              }}
            >
              <Box
                sx={{
                  position: "relative",
                  width: "76%",
                  maxWidth: 320,
                  height: "46%",
                  maxHeight: 190,
                  borderRadius: 2,
                  boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.36)",
                }}
              >
                <Box
                  sx={{
                    position: "absolute",
                    top: -2,
                    left: -2,
                    width: 26,
                    height: 26,
                    borderTop: 3,
                    borderLeft: 3,
                    borderColor: "primary.main",
                    borderTopLeftRadius: 8,
                  }}
                />
                <Box
                  sx={{
                    position: "absolute",
                    top: -2,
                    right: -2,
                    width: 26,
                    height: 26,
                    borderTop: 3,
                    borderRight: 3,
                    borderColor: "primary.main",
                    borderTopRightRadius: 8,
                  }}
                />
                <Box
                  sx={{
                    position: "absolute",
                    bottom: -2,
                    left: -2,
                    width: 26,
                    height: 26,
                    borderBottom: 3,
                    borderLeft: 3,
                    borderColor: "primary.main",
                    borderBottomLeftRadius: 8,
                  }}
                />
                <Box
                  sx={{
                    position: "absolute",
                    bottom: -2,
                    right: -2,
                    width: 26,
                    height: 26,
                    borderBottom: 3,
                    borderRight: 3,
                    borderColor: "primary.main",
                    borderBottomRightRadius: 8,
                  }}
                />
                <Box
                  sx={{
                    position: "absolute",
                    left: "8%",
                    right: "8%",
                    top: "50%",
                    height: 2,
                    transform: "translateY(-50%)",
                    bgcolor: "primary.main",
                    opacity: 0.75,
                    borderRadius: 1,
                  }}
                />
              </Box>
            </Box>

            <Box
              sx={{
                position: "absolute",
                left: 12,
                right: 12,
                bottom: 12,
                display: "flex",
                justifyContent: "center",
                pointerEvents: "none",
              }}
            >
              <Typography
                variant="caption"
                sx={{
                  px: 1.5,
                  py: 0.5,
                  borderRadius: 99,
                  bgcolor: "rgba(0, 0, 0, 0.58)",
                  color: "common.white",
                  fontSize: 12,
                  textAlign: "center",
                }}
              >
                {focusMessage || "Наведіть приціл на штрихкод або QR"}
              </Typography>
            </Box>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 1,
              mt: 1.5,
            }}
          >
            <Button
              type="button"
              variant="outlined"
              onClick={() => void handleRefocus()}
              sx={{
                minHeight: 56,
                px: 1,
                py: 1,
                flexDirection: "column",
                gap: 0.35,
                fontSize: 12,
                lineHeight: 1.2,
              }}
            >
              <CenterFocusStrongOutlined fontSize="small" />
              <span>Фокус</span>
            </Button>
            <Button
              type="button"
              variant="outlined"
              onClick={() => fileInputRef.current?.click()}
              sx={{
                minHeight: 56,
                px: 1,
                py: 1,
                flexDirection: "column",
                gap: 0.35,
                fontSize: 12,
                lineHeight: 1.2,
              }}
            >
              <PhotoCameraOutlined fontSize="small" />
              <span>З фото</span>
            </Button>
            <Button
              type="button"
              variant={showSettings ? "contained" : "outlined"}
              onClick={() => setShowSettings((current) => !current)}
              sx={{
                minHeight: 56,
                px: 1,
                py: 1,
                flexDirection: "column",
                gap: 0.35,
                fontSize: 12,
                lineHeight: 1.2,
              }}
            >
              <TuneOutlined fontSize="small" />
              <span>Налаштування</span>
            </Button>
          </Box>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void scanPhoto(file);
              event.target.value = "";
            }}
          />

          <Collapse in={showSettings} unmountOnExit>
            <Paper
              variant="outlined"
              sx={{ mt: 1.5, p: 1.5, borderRadius: 2.5, bgcolor: "action.hover" }}
            >
              <Stack spacing={1.5}>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: torchSupported
                      ? "repeat(2, minmax(0, 1fr))"
                      : "1fr",
                    gap: 1,
                  }}
                >
                  <Button
                    type="button"
                    variant="outlined"
                    startIcon={<RefreshOutlined />}
                    onClick={() => {
                      setFocusMessage("Перезапуск камери…");
                      setRestartKey((current) => current + 1);
                    }}
                    sx={{ minHeight: 46, px: 1.5, fontSize: 13 }}
                  >
                    Перезапуск камери
                  </Button>
                  {torchSupported && (
                    <Button
                      type="button"
                      variant={torchEnabled ? "contained" : "outlined"}
                      startIcon={
                        torchEnabled ? (
                          <FlashlightOffOutlined />
                        ) : (
                          <FlashlightOnOutlined />
                        )
                      }
                      onClick={() => void handleToggleTorch()}
                      sx={{ minHeight: 46, px: 1.5, fontSize: 13 }}
                    >
                      {torchEnabled ? "Вимкнути світло" : "Ліхтарик"}
                    </Button>
                  )}
                </Box>
                {zoomRange && (
                  <Box sx={{ px: 1 }}>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ fontWeight: 600 }}
                    >
                      Зум: {zoomValue.toFixed(1)}×
                    </Typography>
                    <Slider
                      min={zoomRange.min}
                      max={zoomRange.max}
                      step={zoomRange.step}
                      value={zoomValue}
                      onChange={(_event, value) => {
                        if (typeof value === "number") {
                          void handleZoomChange(value);
                        }
                      }}
                      sx={{
                        py: 1.5,
                        "& .MuiSlider-thumb": { width: 22, height: 22 },
                      }}
                    />
                  </Box>
                )}
                {!torchSupported && !zoomRange && (
                  <Typography variant="caption" color="text.secondary">
                    Браузер не підтримує керування ліхтариком чи зумом.
                    Торкніться кадру або натисніть «Фокус», щоб оновити
                    різкість.
                  </Typography>
                )}
              </Stack>
            </Paper>
          </Collapse>
        </DialogContent>
        <DialogActions sx={{ px: { xs: 1.5, sm: 3 }, pb: { xs: 1.5, sm: 2 }, pt: 0 }}>
          <Button
            onClick={() => setOpen(false)}
            variant="outlined"
            color="inherit"
            fullWidth
            sx={{ minHeight: 46, borderColor: "divider" }}
          >
            Закрити
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
