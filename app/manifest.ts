import type { MetadataRoute } from "next";
import { BASE } from "@/lib/base";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Splitright", short_name: "Splitright", id: BASE, scope: BASE, start_url: BASE, display: "standalone", background_color: "#f3f3f1", theme_color: "#1042c6",
    icons: [{ src: `${BASE}/icon-192.png`, sizes: "192x192", type: "image/png" }, { src: `${BASE}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" }, { src: `${BASE}/icon-512.png`, sizes: "512x512", type: "image/png" }] };
}
