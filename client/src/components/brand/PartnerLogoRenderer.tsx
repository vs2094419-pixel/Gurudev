"use client";

import React, { useEffect, useState } from "react";
import { SVG_LOGO_MAP, type PartnerCompany } from "@/lib/partners-config";

export type PartnerLogoSizeMode = "card" | "strip" | "admin" | "mini";

interface PartnerLogoProps {
  partner: PartnerCompany;
  color?: string;
  className?: string;
  sizeMode?: PartnerLogoSizeMode;
}

interface AnalyzedLogo {
  src: string;
  ratio: number;
}

function getSmartLogoClasses(
  ratio: number | null,
  sizeMode: PartnerLogoSizeMode
): string {
  // Always use max-w-full + w-auto + h-auto + max-h-* so logos preserve aspect ratio
  // and NEVER overflow their card/container width.
  const r = ratio ?? 2.2;

  if (sizeMode === "mini") {
    if (r < 1.35) return "max-h-7 max-w-full w-auto h-auto";
    if (r < 2.75) return "max-h-8 max-w-full w-auto h-auto";
    return "max-h-5 max-w-full w-auto h-auto";
  }

  if (sizeMode === "strip") {
    if (r < 1.35) return "max-h-14 sm:max-h-16 max-w-[125px] w-auto h-auto";
    if (r < 2.75) return "max-h-13 sm:max-h-15 max-w-[148px] w-auto h-auto";
    return "max-h-7 sm:max-h-8 max-w-[136px] w-auto h-auto";
  }

  if (sizeMode === "admin") {
    if (r < 1.35) return "max-h-14 sm:max-h-16 max-w-full w-auto h-auto";
    if (r < 2.75) return "max-h-14 sm:max-h-16 max-w-full w-auto h-auto";
    return "max-h-9 sm:max-h-11 max-w-full w-auto h-auto";
  }

  // "card" (Hardware & Networking cards)
  if (r < 1.35) return "max-h-14 sm:max-h-16 max-w-full w-auto h-auto";
  if (r < 2.75) return "max-h-12 sm:max-h-14 max-w-full w-auto h-auto";
  return "max-h-8 sm:max-h-9 max-w-full w-auto h-auto";
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

function analyzeAndCleanLogo(
  url: string,
  targetWhite: boolean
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
        const maxDim = 800;
        const scale = Math.min(1, maxDim / Math.max(nw, nh));
        const w = Math.max(1, Math.round(nw * scale));
        const h = Math.max(1, Math.round(nh * scale));

        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ src: url, ratio: fallbackRatio });
          return;
        }

        ctx.drawImage(img, 0, 0, w, h);
        const imgData = ctx.getImageData(0, 0, w, h);
        const { data } = imgData;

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

        // Check if all 4 corners share a uniform opaque solid background color
        // (e.g. black #000000, dark navy #0b1528, indigo #0f1738, white #ffffff, etc.)
        const opaqueCorners = corners.every(([, , , a]) => a >= 220);
        let isUniformSolidBg = false;
        let bgR = 0;
        let bgG = 0;
        let bgB = 0;

        if (opaqueCorners) {
          bgR = (corners[0][0] + corners[1][0] + corners[2][0] + corners[3][0]) / 4;
          bgG = (corners[0][1] + corners[1][1] + corners[2][1] + corners[3][1]) / 4;
          bgB = (corners[0][2] + corners[1][2] + corners[2][2] + corners[3][2]) / 4;
          isUniformSolidBg = corners.every(([r, g, b]) => {
            const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
            return dist <= 32;
          });
        }

        let modified = false;

        if (isUniformSolidBg) {
          // Strip the uniform solid background to transparent alpha=0 with edge decontamination
          // so the logo blends cleanly onto ANY section background (#0b1528, #f9b233, #0f1738).
          const bgIsLight = bgR > 205 && bgG > 205 && bgB > 205;
          const bgIsDark = bgR < 45 && bgG < 45 && bgB < 45;
          const bgMax = Math.max(bgR, bgG, bgB);

          if (bgIsDark && targetWhite) {
            // White/light artwork on dark/black background: extract pure crisp white alpha matte
            // so thin strokes and circular seals stay bright white instead of muddy gray.
            for (let i = 0; i < data.length; i += 4) {
              const r = data[i];
              const g = data[i + 1];
              const b = data[i + 2];
              const a = data[i + 3];
              if (a <= 15) continue;

              const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
              if (dist <= 16) {
                data[i + 3] = 0;
                modified = true;
                continue;
              }

              const maxC = Math.max(r, g, b);
              const minC = Math.min(r, g, b);
              if (maxC - minC < 32) {
                const denom = Math.max(1, 225 - bgMax);
                const t = Math.min(1, Math.max(0, (maxC - bgMax - 6) / denom));
                const boosted = Math.pow(t, 0.72);
                data[i] = 255;
                data[i + 1] = 255;
                data[i + 2] = 255;
                data[i + 3] = clampByte(a * boosted);
                modified = true;
              } else if (dist < 64) {
                const factor = (dist - 16) / (64 - 16);
                data[i] = clampByte((r - bgR * (1 - factor)) / factor);
                data[i + 1] = clampByte((g - bgG * (1 - factor)) / factor);
                data[i + 2] = clampByte((b - bgB * (1 - factor)) / factor);
                data[i + 3] = clampByte(a * factor);
                modified = true;
              }
            }
          } else {
            const hardCutoff = 32;
            const softCutoff = 76;

            let darkGrayCount = 0;
            let visibleCount = 0;

            for (let i = 0; i < data.length; i += 4) {
              const r = data[i];
              const g = data[i + 1];
              const b = data[i + 2];
              const a = data[i + 3];
              if (a <= 15) continue;

              const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
              if (dist <= hardCutoff) {
                data[i + 3] = 0;
                modified = true;
              } else if (dist < softCutoff) {
                const factor = (dist - hardCutoff) / (softCutoff - hardCutoff);
                data[i] = clampByte((r - bgR * (1 - factor)) / factor);
                data[i + 1] = clampByte((g - bgG * (1 - factor)) / factor);
                data[i + 2] = clampByte((b - bgB * (1 - factor)) / factor);
                data[i + 3] = clampByte(a * factor);
                modified = true;
              }

              if (data[i + 3] > 60) {
                visibleCount++;
                const maxC = Math.max(data[i], data[i + 1], data[i + 2]);
                const minC = Math.min(data[i], data[i + 1], data[i + 2]);
                if (maxC < 95 && maxC - minC < 28) {
                  darkGrayCount++;
                }
              }
            }

            // If a black/dark monochrome logo was uploaded on a white background,
            // flip dark grayscale foreground pixels to crisp white so it stays visible on dark/gold sections.
            if (targetWhite && bgIsLight && visibleCount > 0 && darkGrayCount / visibleCount > 0.65) {
              for (let i = 0; i < data.length; i += 4) {
                if (data[i + 3] <= 15) continue;
                const maxC = Math.max(data[i], data[i + 1], data[i + 2]);
                const minC = Math.min(data[i], data[i + 1], data[i + 2]);
                if (maxC < 110 && maxC - minC < 30) {
                  data[i] = 255;
                  data[i + 1] = 255;
                  data[i + 2] = 255;
                }
              }
            }
          }

          if (modified) {
            ctx.putImageData(imgData, 0, 0);
          }
        } else if (!isTransparentBg) {
          resolve({ src: url, ratio: fallbackRatio });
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
            if (data[idx + 3] > 15) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        if (maxX < minX || maxY < minY) {
          resolve({ src: url, ratio: fallbackRatio });
          return;
        }

        const cw = maxX - minX + 1;
        const ch = maxY - minY + 1;
        const tightRatio = cw / ch;

        // Crop out excess empty margin or output cleaned transparent PNG
        if (modified || cw < w * 0.96 || ch < h * 0.96) {
          const cropCanvas = document.createElement("canvas");
          cropCanvas.width = cw;
          cropCanvas.height = ch;
          const cropCtx = cropCanvas.getContext("2d");
          if (cropCtx) {
            cropCtx.drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);
            resolve({
              src: cropCanvas.toDataURL("image/png"),
              ratio: tightRatio,
            });
            return;
          }
        }

        resolve({ src: url, ratio: tightRatio });
      } catch {
        resolve({ src: url, ratio: fallbackRatio });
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

    const targetWhite = color.toLowerCase() === "#ffffff";
    analyzeAndCleanLogo(partner.logoUrl, targetWhite).then((res) => {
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

    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={displaySrc}
        alt={partner.name}
        onLoad={(e) => {
          if (!analyzed) {
            const el = e.currentTarget;
            if (el.naturalWidth && el.naturalHeight) {
              setAnalyzed({
                src: partner.logoUrl!,
                ratio: el.naturalWidth / el.naturalHeight,
              });
            }
          }
        }}
        className={`${opticalClass} object-contain select-none`}
      />
    );
  }

  // Auto-matched bold sans-serif wordmark for custom companies without an uploaded image
  const nameLen = partner.name.trim().length;
  const textSize =
    sizeMode === "mini"
      ? "text-xs"
      : nameLen > 14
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
