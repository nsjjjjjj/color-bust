import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";
import "./sizes.css";
import "./game-ui.css";
import "./reward.css";
import "./cards.css";
import "./route.css";
import "./lobby.css";
import "./result.css";
import "./juice.css";
import "./compact.css";
import "./reactor.css";
import "./reactor-play.css";
import "./deck-select.css";
import "./guide.css";
import "./piles.css";
import "./pc.css";
import "./shop.css";
import "./held.css";
import "./account.css";
import { PwaRegister } from "./pwa-register";
import { MENU_EDGE_COLOR } from "./fx/themes";

const description =
  "네 가지 색의 숫자 카드로 패턴을 만들고, 촉매로 한 수를 뒤집는 로그라이크 카드 게임.";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: MENU_EDGE_COLOR,
};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const metadataBase = new URL(`${protocol}://${host}`);
  const socialImage = new URL("/og.png", metadataBase).toString();
  return {
    metadataBase,
    title: "MELTDOWN — 픽셀 카드 로그라이크",
    description,
    manifest: "/manifest.webmanifest",
    applicationName: "MELTDOWN",
    appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "MELTDOWN" },
    icons: { icon: "/icons/icon.svg", shortcut: "/icons/icon.svg", apple: "/icons/icon.svg" },
    openGraph: {
      type: "website",
      title: "MELTDOWN",
      description,
      images: [{ url: socialImage, width: 1732, height: 908, alt: "MELTDOWN 픽셀 카드 게임" }],
    },
    twitter: { card: "summary_large_image", title: "MELTDOWN", description, images: [socialImage] },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <link rel="preload" as="image" href="/art/card-frame-red.png" />
        <link rel="preload" as="image" href="/art/card-frame-yellow.png" />
        <link rel="preload" as="image" href="/art/card-frame-green.png" />
        <link rel="preload" as="image" href="/art/card-frame-blue.png" />
        <link rel="preload" as="image" href="/art/backs/core.png" />
      </head>
      <body>
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
