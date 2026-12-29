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

export default function BarcodeScanner({
  onDetected,
}: {
  onDetected: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const onDetectedRef = useRef(onDetected);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const scanInProgressRef = useRef(false);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const videoElement = videoRef.current;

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
        const { readBarcodes } = await import("zxing-wasm/reader");
        if (cancelled) return;

        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoElement;
        if (!video) throw new Error("Відеоелемент камери недоступний.");
        video.srcObject = stream;
        await video.play();

        const canvas = document.createElement("canvas");
        let lastScanAt = 0;

        const scanFrame = (timestamp: number) => {
          if (cancelled) return;
          animationFrameRef.current = requestAnimationFrame(scanFrame);
          if (
            scanInProgressRef.current ||
            timestamp - lastScanAt < 250 ||
            video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
            video.videoWidth === 0 ||
            video.videoHeight === 0
          ) {
            return;
          }

          lastScanAt = timestamp;
          scanInProgressRef.current = true;
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const context = canvas.getContext("2d");
          if (!context) {
            scanInProgressRef.current = false;
            return;
          }
          context.drawImage(video, 0, 0, canvas.width, canvas.height);

          void readBarcodes(
            context.getImageData(0, 0, canvas.width, canvas.height),
            {
              formats: ["AllReadable"],
              maxNumberOfSymbols: 1,
              tryHarder: true,
            },
          )
            .then((results) => {
              const value = results[0]?.text.trim();
              if (value && !cancelled) {
                onDetectedRef.current(value);
                setOpen(false);
              }
            })
            .catch(() => undefined)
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
      if (videoElement) {
        videoElement.pause();
        videoElement.srcObject = null;
      }
    };
  }, [open]);

  async function scanPhoto(file: File) {
    setErrorMessage("");
    try {
      const { readBarcodes } = await import("zxing-wasm/reader");
      const results = await readBarcodes(file, {
        formats: ["AllReadable"],
        maxNumberOfSymbols: 1,
        tryHarder: true,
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
              ref={videoRef}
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
