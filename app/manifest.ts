import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Barabar", short_name: "Barabar", start_url: "/", display: "standalone", background_color: "#f3f3f1", theme_color: "#1042c6",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }] };
}
