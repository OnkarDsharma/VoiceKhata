"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";

export function UpiQr({ link, size = 160 }: { link: string; size?: number }) {
  const [src, setSrc] = useState<string>("");
  useEffect(() => {
    QRCode.toDataURL(link, { width: size * 2, margin: 1, color: { dark: "#1d2438", light: "#ffffff" } }).then(setSrc).catch(() => setSrc(""));
  }, [link, size]);
  if (!src) return <div style={{ width: size, height: size }} className="animate-pulse rounded-lg bg-line" />;
  // eslint-disable-next-line @next/next/no-img-element -- data URL, no optimisation needed
  return <img src={src} width={size} height={size} alt="UPI QR code" className="rounded-lg" />;
}
