"use client";

import React, { useEffect, useState } from "react";
import { SVG_LOGO_MAP, type PartnerCompany } from "@/lib/partners-config";

export type PartnerLogoSizeMode = "card" | "strip" | "admin";

interface PartnerLogoProps {
  partner: PartnerCompany;
  color?: string;
  className?: string;
  sizeMode?: PartnerLogoSizeMode;
}

interface AnalyzedLogo {
  src: string;
  ratio: number;
  blendScreen: boolean;
}

function getSmartLogoClasses(
  ratio: number | null,
  sizeMode: PartnerLogoSizeMode
): string {
  // Always use max-w-full + w-auto + h-auto + max-h-* so logos preserve aspect ratio
  // and NEVER overflow their card/container width.
  const r = ratio ?? 2.2;

  if (sizeMode === "strip") {
    if (r < 1.35) return "max-h-10 sm:max-h-11 max-w-[115px] w-auto h-auto";
    if (r < 2.75) return "max-h-10 sm:max-h-12 max-w-[140px] w-auto h-auto";
    return "max-h-7 sm:max-h-8 max-w-[136px] w-auto h-auto";
  }

  if (sizeMode === "admin") {
    if (r < 1.35) return "max-h-12 sm:max-h-14 max-w-full w-auto h-auto";
    if (r < 2.75) return "max-h-14 sm:max-h-16 max-w-full w-auto h-auto";
    return "max-h-9 sm:max-h-11 max-w-full w-auto h-auto";
  }

  // "card" (Hardware & Networking cards)
  if (r < 1.35) return "max-h-11 sm:max-h-12 max-w-full w-auto h-auto";
  if (r < 2.75) return "max-h-12 sm:max-h-13 max-w-full w-auto h-auto";
  return "max-h-8 sm:max-h-9 max-w-full w-auto h-auto";
}

function analyzeAndTrimLogo(
  url: string,
  onDarkBg: boolean
): Promise<AnalyzedLogo | null> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(null);
      return;
    }

    const img = new window.Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      const nw = img.naturalWidth || 1;
      const nh = img.naturalHeight || 1;
      const fallbackRatio = nw / nh;

      try {
        // Scale down oversized uploads slightly for fast pixel inspection
        const maxDim = 800;
        const scale = Math.min(1, maxDim / Math.max(nw, nh));
        const w = Math.max(1, Math.round(nw * scale));
        const h = Math.max(1, Math.round(nh * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ src: url, ratio: fallbackRatio, blendScreen: false });
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const { data } = ctx.getImageData(0, 0, w, h);

        const pixelAt = (x: number, y: number) => {
          const i = (y * w + x) * 4;
          return [data[i], data[i + 1], data[i + 2], data[i + 3]];
        };

        const corners = [
          pixelAt(0, 0),
          pixelAt(w - 1, 0),
          pixelAt(0, h - 1),
          pixelAt(w - 1, h - 1),
        ];

        const isTransparentBg = corners.every(([, , , a]) => a <= 15);
        const isBlackBg =
          onDarkBg &&
          corners.every(([r, g, b, a]) => r <= 24 && g <= 24 && b <= 24 && a >= 235);

        if (!isTransparentBg && !isBlackBg) {
          resolve({ src: url, ratio: fallbackRatio, blendScreen: false });
          return;
        }

        // Find tight bounding box of visible logo artwork
        let minX = w;
        let minY = h;
        let maxX = -1;
        let maxY = -1;

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = (y * w + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];

            const isContent = isTransparentBg
              ? a > 15
              : a > 15 && (r > 28 || g > 28 || b > 28);

            if (isContent) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX < minX || maxY < minY) {
          resolve({ src: url, ratio: fallbackRatio, blendScreen: isBlackBg });
          return;
        }

        const cw = maxX - minX + 1;
        const ch = maxY - minY + 1;
        const tightRatio = cw / ch;

        // Crop out excess empty margin if padding exceeds ~4%
        if (cw < w * 0.96 || ch < h * 0.96) {
          const cropCanvas = document.createElement("canvas");
          cropCanvas.width = cw;
          cropCanvas.height = ch;
          const cropCtx = cropCanvas.getContext("2d");
          if (cropCtx) {
            cropCtx.drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
            resolve({
              src: cropCanvas.toDataURL("image/png"),
              ratio: tightRatio,
              blendScreen: isBlackBg,
            });
            return;
          }
        }

        resolve({ src: url, ratio: tightRatio, blendScreen: isBlackBg });
      } catch {
        // Fallback when CORS blocks getImageData: still match aspect ratio
        resolve({ src: url, ratio: fallbackRatio, blendScreen: false });
      }
    };

    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function PartnerLogoRenderer({
  partner,
  color = "#ffffff",
  className = "h-8 sm:h-9 max-h-10 max-w-[130px] w-auto",
  sizeMode = "card",
}: PartnerLogoProps) {
  const [analyzed, setAnalyzed] = useState<AnalyzedLogo | null>(null);

  useEffect(() => {
    let active = true;
    if (!partner.logoUrl || (partner.svgKey && SVG_LOGO_MAP[partner.svgKey])) {
      setAnalyzed(null);
      return;
    }

    const onDarkBg = color.toLowerCase() === "#ffffff";
    analyzeAndTrimLogo(partner.logoUrl, onDarkBg).then((res) => {
      if (active && res) setAnalyzed(res);
    });

    return () => {
      active = false;
    };
  }, [partner.logoUrl, partner.svgKey, color]);

  // Ensure an explicit height is present so inline SVGs never collapse to 0 height in flex containers
  const effectiveClass = /\bh-|\bh\[/.test(className)
    ? className
    : `h-8 sm:h-9 ${className}`;

  if (partner.svgKey && SVG_LOGO_MAP[partner.svgKey]) {
    const Component = SVG_LOGO_MAP[partner.svgKey];
    return <Component color={color} className={effectiveClass} />;
  }

  if (partner.logoUrl) {
    const displaySrc = analyzed?.src || partner.logoUrl;
    const opticalClass = getSmartLogoClasses(analyzed?.ratio ?? null, sizeMode);
    const blendClass = analyzed?.blendScreen ? "mix-blend-screen" : "";

    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={displaySrc}
        alt={partner.name}
        onLoad={(e) => {
          // Immediate fallback ratio on initial render if canvas isn't ready yet
          if (!analyzed) {
            const el = e.currentTarget;
            if (el.naturalWidth && el.naturalHeight) {
              setAnalyzed({
                src: partner.logoUrl!,
                ratio: el.naturalWidth / el.naturalHeight,
                blendScreen: false,
              });
            }
          }
        }}
        className={`${opticalClass} object-contain select-none ${blendClass}`}
      />
    );
  }

  // Auto-matched bold sans-serif wordmark for custom companies without an uploaded image
  const nameLen = partner.name.trim().length;
  const textSize =
    nameLen > 14
      ? "text-sm sm:text-base"
      : nameLen > 9
      ? "text-base sm:text-lg"
      : "text-lg sm:text-xl";

  return (
    <span
      style={{ color }}
      className={`font-sans ${textSize} font-black tracking-tight text-center max-w-full px-2 line-clamp-1 select-none`}
    >
      {partner.name}
    </span>
  );
}
