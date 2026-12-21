import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "campusbaba — Coaching Management Platform",
    short_name: "campusbaba",
    description: "Attendance, fees with bKash & Nagad, exams, results and parent SMS in one place.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8fafc",
    theme_color: "#2563eb",
    icons: [
      { src: "/brand/campusbaba-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/campusbaba-icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/campusbaba-icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
