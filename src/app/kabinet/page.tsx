import type { Metadata } from "next";
import Script from "next/script";
import { CabinetApp } from "./cabinet-app";

export const metadata: Metadata = { title: "Shaxsiy kabinet · BESHCHINOR" };

export default function KabinetPage() {
  return (
    <>
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="afterInteractive" />
      <CabinetApp />
    </>
  );
}
