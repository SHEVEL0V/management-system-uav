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
  Stack,
} from "@mui/material";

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
  const [videoMounted, setVideoMounted] = useState(false);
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
  }, [open, videoMounted]);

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
            sx={{
              width: "100%",
              minHeight: 260,
              borderRadius: 2,
              overflow: "hidden",
              bgcolor: "common.black",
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
          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
            <Button
              type="button"
              variant="text"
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
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Закрити</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
