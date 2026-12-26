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
} from "@mui/material";

type BarcodeDetectorInstance = {
  detect: (
    source: HTMLVideoElement,
  ) => Promise<Array<{ rawValue: string }>>;
};

type BarcodeDetectorConstructor = {
  new (options: { formats: string[] }): BarcodeDetectorInstance;
  getSupportedFormats(): Promise<string[]>;
};

type WindowWithBarcodeDetector = Window & {
  BarcodeDetector?: BarcodeDetectorConstructor;
};

export default function BarcodeScanner({
  onDetected,
}: {
  onDetected: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const onDetectedRef = useRef(onDetected);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let animationFrame = 0;
    const videoElement = videoRef.current;

    async function scan() {
      const Detector = (window as WindowWithBarcodeDetector).BarcodeDetector;
      if (!Detector) {
        setErrorMessage(
          "Сканер недоступний у цьому браузері. Введіть серійний номер вручну.",
        );
        return;
      }

      try {
        const supported = await Detector.getSupportedFormats();
        const formats = [
          "code_128",
          "code_39",
          "ean_13",
          "ean_8",
          "qr_code",
          "upc_a",
          "upc_e",
        ].filter((format) => supported.includes(format));
        if (formats.length === 0) {
          setErrorMessage("Браузер не підтримує поширені формати штрихкодів.");
          return;
        }

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
        });
        if (cancelled || !videoElement) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        const video = videoElement;
        video.srcObject = stream;
        await video.play();

        const detector = new Detector({ formats });
        const detectFrame = async () => {
          if (cancelled) return;
          try {
            const [barcode] = await detector.detect(video);
            if (barcode?.rawValue) {
              onDetectedRef.current(barcode.rawValue);
              setOpen(false);
              return;
            }
          } catch {
            setErrorMessage("Не вдалося прочитати штрихкод. Спробуйте ще раз.");
            setOpen(false);
            return;
          }
          animationFrame = requestAnimationFrame(() => void detectFrame());
        };
        await detectFrame();
      } catch (error) {
        if (cancelled) return;
        setErrorMessage(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "Надайте браузеру дозвіл на камеру, щоб сканувати штрихкод."
            : "Не вдалося запустити камеру. Перевірте її доступність і дозвіл.",
        );
      }
    }

    void scan();
    return () => {
      cancelled = true;
      cancelAnimationFrame(animationFrame);
      stream?.getTracks().forEach((track) => track.stop());
      if (videoElement) videoElement.srcObject = null;
    };
  }, [open]);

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
      >
        <DialogTitle>Сканування серійного номера</DialogTitle>
        <DialogContent>
          {errorMessage ? (
            <Alert severity="warning">{errorMessage}</Alert>
          ) : (
            <Box
              component="video"
              ref={videoRef}
              autoPlay
              muted
              playsInline
              sx={{
                display: "block",
                width: "100%",
                minHeight: 240,
                bgcolor: "common.black",
                borderRadius: 2,
                objectFit: "cover",
              }}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Закрити</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
