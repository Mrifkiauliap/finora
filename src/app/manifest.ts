import type { MetadataRoute } from "next";
import { APP_CONFIG } from "@/config/app";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/app",
    name: `${APP_CONFIG.name} — ${APP_CONFIG.tagline}`,
    short_name: APP_CONFIG.name,
    description:
      "Aplikasi pengelola keuangan pribadi multi-akun yang menjaga penuh privasi Anda langsung dari perangkat.",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone"],
    orientation: "any",
    prefer_related_applications: false,
    lang: "id-ID",
    background_color: "#0B1220",
    theme_color: "#0B1220",
    categories: ["finance", "productivity"],
    icons: [
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Catat Transaksi",
        short_name: "Catat",
        description: "Tambah pemasukan atau pengeluaran baru",
        url: "/app/transactions/new",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Akun & Dompet",
        short_name: "Akun",
        description: "Lihat saldo bank, e-wallet, dan transfer antar-akun",
        url: "/app/accounts",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Tinjauan Bulanan",
        short_name: "Tinjauan",
        description: "Ringkasan eksekutif performa keuangan bulanan",
        url: "/app/review",
        icons: [{ src: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
