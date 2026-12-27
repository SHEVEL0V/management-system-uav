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

type Html5QrcodeInstance = {
  start(
    camera: { facingMode: "environment" },
    config: { fps: number; qrbox: number; aspectRatio: number },
    onSuccess: (decodedText: string) => void,
    onError: (errorMessage: string) => void,
  ): Promise<null>;
  stop(): Promise<void>;
  scanFileV2(
    file: File,
    showImage: boolean,
  ): Promise<{ decodedText: string }>;
  clear(): void;
};

export default function BarcodeScanner({
  onDetected,
}: {
  onDetected: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const scannerRef = useRef<Html5QrcodeInstance | null>(null);
  const onDetectedRef = useRef(onDetected);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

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
        const { Html5Qrcode } = await import("html5-qrcode");
        if (cancelled) return;

        const scanner = new Html5Qrcode("barcode-camera-region", {
          verbose: false,
          formatsToSupport: [
            2,
            3,
            4,
            5,
            9,
            10,
            14,
            15,
          ],
        }) as unknown as Html5QrcodeInstance;
        scannerRef.current = scanner;

        await scanner.start(
          { facingMode: "environment" },
          { fps: 12, qrbox: 260, aspectRatio: 1.333 },
          (decodedText) => {
            const value = decodedText.trim();
            if (!value) return;
            onDetectedRef.current(value);
            setOpen(false);
          },
          () => undefined,
        );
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
      const scanner = scannerRef.current;
      scannerRef.current = null;
      if (scanner) {
        void scanner.stop().catch(() => undefined).finally(() => {
          scanner.clear();
        });
      }
    };
  }, [open]);

  async function scanPhoto(file: File) {
    setErrorMessage("");
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("barcode-photo-scanner", {
        verbose: false,
      }) as unknown as Html5QrcodeInstance;
      const result = await scanner.scanFileV2(file, false);
      const value = result.decodedText.trim();
      if (!value) throw new Error("Штрихкод не розпізнано.");
      onDetectedRef.current(value);
      setOpen(false);
      scanner.clear();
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
            id="barcode-camera-region"
            sx={{
              width: "100%",
              minHeight: 260,
              borderRadius: 2,
              overflow: "hidden",
              bgcolor: "common.black",
              "& video": {
                width: "100%",
                height: "260px",
                objectFit: "cover",
              },
            }}
          />
          <Box id="barcode-photo-scanner" sx={{ display: "none" }} />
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
