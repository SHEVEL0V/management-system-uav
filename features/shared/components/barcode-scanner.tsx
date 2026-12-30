"use client";

import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Slider,
  Stack,
  Typography,
} from "@mui/material";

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
          paper: { sx: { m: 1, maxWidth: "calc(100% - 16px)" } },
        }}
      >
        <DialogTitle>Сканування серійного номера</DialogTitle>
        <DialogContent>
          {errorMessage && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {errorMessage}
            </Alert>
          )}
          <Box
            onClick={() => void handleRefocus()}
            sx={{
              width: "100%",
              minHeight: 260,
              borderRadius: 2,
              overflow: "hidden",
              bgcolor: "common.black",
              cursor: "pointer",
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
                height: 260,
                objectFit: "cover",
              }}
            />
          </Box>
          {focusMessage && (
            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 1 }}
            >
              {focusMessage}
            </Typography>
          )}
          <Stack
            direction="row"
            spacing={1}
            sx={{ mt: 2, flexWrap: "wrap", rowGap: 1 }}
          >
            <Button
              type="button"
              variant="outlined"
              size="small"
              onClick={() => void handleRefocus()}
            >
              Оновити фокус
            </Button>
            <Button
              type="button"
              variant="text"
              size="small"
              onClick={() => setShowSettings((current) => !current)}
            >
              {showSettings ? "Сховати налаштування" : "Налаштування"}
            </Button>
            <Button
              type="button"
              variant="text"
              size="small"
              onClick={() => fileInputRef.current?.click()}
            >
              Сканувати з фото
            </Button>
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
          </Stack>
          {showSettings && (
            <Stack spacing={1.5} sx={{ mt: 2 }}>
              <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", rowGap: 1 }}>
                <Button
                  type="button"
                  size="small"
                  variant="outlined"
                  onClick={() => {
                    setFocusMessage("Перезапуск камери…");
                    setRestartKey((current) => current + 1);
                  }}
                >
                  Перезапустити камеру
                </Button>
                {torchSupported && (
                  <Button
                    type="button"
                    size="small"
                    variant={torchEnabled ? "contained" : "outlined"}
                    onClick={() => void handleToggleTorch()}
                  >
                    {torchEnabled ? "Вимкнути ліхтарик" : "Увімкнути ліхтарик"}
                  </Button>
                )}
              </Stack>
              {zoomRange && (
                <Box sx={{ px: 1 }}>
                  <Typography variant="caption" color="text.secondary">
                    Зум: {zoomValue.toFixed(1)}×
                  </Typography>
                  <Slider
                    size="small"
                    min={zoomRange.min}
                    max={zoomRange.max}
                    step={zoomRange.step}
                    value={zoomValue}
                    onChange={(_event, value) => {
                      if (typeof value === "number") {
                        void handleZoomChange(value);
                      }
                    }}
                  />
                </Box>
              )}
              {!torchSupported && !zoomRange && (
                <Typography variant="caption" color="text.secondary">
                  Цей браузер не підтримує ручне керування ліхтариком чи зумом.
                  Торкніться зображення або натисніть «Перезапустити камеру»,
                  щоб оновити фокус.
                </Typography>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Закрити</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
