import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "大澳棚屋・水上跳躍王 3D · Tai O Water Hopper 3D",
  description:
    "黃昏大澳漁村 3D 街機跳躍遊戲：喺棚屋木橋、搖擺木舢舨同會下沉嘅浮桶之間一路向前跳，儲蝦醬樽同鹹魚串開 Combo 同 Fever 2×，偶爾仲有中華白海豚跳出水面同你打氣！A cel-shaded 3D Tai O water-hopping arcade game across golden-sunset stilt-house piers, drifting sampans and sinking barrels, built with Next.js, Three.js and TypeScript.",
  applicationName: "Tai O Water Hopper 3D",
  metadataBase: new URL("https://tai-o-water-hopper-3d.vercel.app"),
  authors: [{ name: "Jacky", url: "https://github.com/jackyson123" }],
  keywords: [
    "大澳",
    "Tai O",
    "棚屋",
    "stilt house",
    "香港",
    "Hong Kong",
    "3D game",
    "Three.js",
    "Next.js",
    "街機",
    "arcade",
    "跳躍",
    "hopper",
    "中華白海豚",
    "網頁遊戲",
  ],
  openGraph: {
    title: "大澳棚屋・水上跳躍王 3D · Tai O Water Hopper 3D",
    description: "黃昏大澳漁村，喺棚屋木橋同舢舨之間一路向前跳！",
    type: "website",
    locale: "zh_HK",
    images: ["/og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "大澳棚屋・水上跳躍王 3D",
    description: "黃昏大澳漁村，喺棚屋木橋同舢舨之間一路向前跳！",
    images: ["/og.png"],
  },
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#ffcf9c",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-HK">
      <body>{children}</body>
    </html>
  );
}
