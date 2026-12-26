import type { Metadata } from "next";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import "./globals.css";
import AppProviders from "@/features/shared/providers";

export const metadata: Metadata = {
  title: "AEROSYS — облік і ремонт БПЛА",
  description:
    "Система обліку, технічного обслуговування та ремонту безпілотників.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uk">
      <body>
        <AppRouterCacheProvider>
          <AppProviders>{children}</AppProviders>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
