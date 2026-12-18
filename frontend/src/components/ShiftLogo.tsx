import type { CSSProperties } from "react";

export type LogoVariant = "icon" | "horizontal" | "stacked" | "monogram";
export type LogoColorMode = "full" | "white" | "navy" | "mono";

interface ShiftLogoProps {
  variant?: LogoVariant;
  colorMode?: LogoColorMode;
  size?: number;
  animated?: boolean;
  showTagline?: boolean;
  className?: string;
  style?: CSSProperties;
}

/**
 * 3x3 Shift Grid primary mark:
 * - Soft faded cells represent scheduling grid
 * - Bright connected path (5 cells snaking through) represents CP-SAT optimisation
 * - Check badge on the final cell represents SL-2026-v1 compliance
 */
export function ShiftGridMark({
  size = 36,
  colorMode = "full",
  animated = false,
}: {
  size?: number;
  colorMode?: LogoColorMode;
  animated?: boolean;
}) {
  const safeSize = Math.max(16, size);
  const gradId = `sg-grad-${colorMode}`;
  const pathGradId = `sg-path-${colorMode}`;

  const bgFill =
    colorMode === "full"
      ? `url(#${gradId})`
      : colorMode === "white"
      ? "rgba(255,255,255,0.16)"
      : colorMode === "navy"
      ? "#0c2340"
      : "currentColor";

  const fadedCellFill =
    colorMode === "full"
      ? "rgba(255,255,255,0.22)"
      : colorMode === "white"
      ? "rgba(255,255,255,0.24)"
      : colorMode === "navy"
      ? "rgba(255,255,255,0.2)"
      : "rgba(128,128,128,0.28)";

  const activeCellFill =
    colorMode === "full"
      ? `url(#${pathGradId})`
      : colorMode === "white"
      ? "#ffffff"
      : colorMode === "navy"
      ? "#5eead4"
      : "#ffffff";

  // 3x3 grid coordinates (padding 10, cell 14x14, gap 4 -> total 64x64)
  const cells = [
    { r: 0, c: 0, x: 10, y: 10, step: 0 }, // active path 1
    { r: 0, c: 1, x: 26, y: 10, step: 1 }, // active path 2
    { r: 0, c: 2, x: 42, y: 10, step: -1 },
    { r: 1, c: 0, x: 10, y: 26, step: -1 },
    { r: 1, c: 1, x: 26, y: 26, step: 2 }, // active path 3
    { r: 1, c: 2, x: 42, y: 26, step: 3 }, // active path 4
    { r: 2, c: 0, x: 10, y: 42, step: -1 },
    { r: 2, c: 1, x: 26, y: 42, step: -1 },
    { r: 2, c: 2, x: 42, y: 42, step: 4 }, // active path 5 + check badge
  ];

  return (
    <svg
      width={safeSize}
      height={safeSize}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="ShiftCore logo mark"
      style={{ flexShrink: 0, display: "block" }}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0c2340" />
          <stop offset="55%" stopColor="#1d5bd6" />
          <stop offset="100%" stopColor="#0891b2" />
        </linearGradient>
        <linearGradient id={pathGradId} x1="10" y1="10" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93c5fd" />
          <stop offset="50%" stopColor="#5eead4" />
          <stop offset="100%" stopColor="#14b8a6" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="64" height="64" rx="14" fill={bgFill} />

      {cells.map((cell) => {
        const isPath = cell.step >= 0;
        const animStyle: CSSProperties | undefined =
          animated && isPath
            ? {
                opacity: 0,
                transformOrigin: `${cell.x + 6}px ${cell.y + 6}px`,
                animation: `sgCellIn 260ms cubic-bezier(0.22, 1, 0.36, 1) ${cell.step * 110}ms forwards`,
              }
            : undefined;

        return (
          <rect
            key={`${cell.r}-${cell.c}`}
            x={cell.x}
            y={cell.y}
            width="12"
            height="12"
            rx="3.5"
            fill={isPath ? activeCellFill : fadedCellFill}
            style={animStyle}
          />
        );
      })}

      {/* Check badge on final path cell */}
      <g
        style={
          animated
            ? {
                opacity: 0,
                transformOrigin: "48px 48px",
                animation: "sgBadgePop 320ms cubic-bezier(0.34, 1.56, 0.64, 1) 620ms forwards",
              }
            : undefined
        }
      >
        <circle cx="48" cy="48" r="8.5" fill="#0d9488" stroke="#ffffff" strokeWidth="2" />
        <path
          d="M44.5 48.2L47 50.6L51.8 45.6"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

/** Monogram "S" cut from two offset shift bars (for favicons & tiny sizes) */
export function ShiftMonogram({ size = 24, colorMode = "full" }: { size?: number; colorMode?: LogoColorMode }) {
  const safeSize = Math.max(16, size);
  const bg = colorMode === "white" ? "rgba(255,255,255,0.2)" : colorMode === "navy" ? "#0c2340" : "#1d5bd6";
  const bar1 = colorMode === "navy" ? "#ffffff" : "#ffffff";
  const bar2 = colorMode === "full" ? "#5eead4" : bar1;

  return (
    <svg width={safeSize} height={safeSize} viewBox="0 0 32 32" fill="none" role="img" aria-label="ShiftCore monogram">
      <rect width="32" height="32" rx="8" fill={bg} />
      <rect x="7" y="8" width="14" height="6" rx="3" fill={bar1} />
      <rect x="11" y="18" width="14" height="6" rx="3" fill={bar2} />
    </svg>
  );
}

export default function ShiftLogo({
  variant = "horizontal",
  colorMode = "full",
  size = 36,
  animated = false,
  showTagline = false,
  className,
  style,
}: ShiftLogoProps) {
  const shiftColor =
    colorMode === "white" ? "#ffffff" : colorMode === "navy" ? "#0c2340" : "var(--color-text-main)";
  const coreColor =
    colorMode === "white" ? "#5eead4" : colorMode === "mono" ? "currentColor" : "var(--ocean-teal, #0d9488)";

  if (variant === "monogram") {
    return <ShiftMonogram size={size} colorMode={colorMode} />;
  }

  if (variant === "icon") {
    return <ShiftGridMark size={size} colorMode={colorMode} animated={animated} />;
  }

  const wordmark = (
    <div style={{ display: "flex", flexDirection: "column", alignItems: variant === "stacked" ? "center" : "flex-start" }}>
      <div
        style={{
          fontSize: variant === "stacked" ? Math.round(size * 0.48) : Math.round(size * 0.56),
          lineHeight: 1.05,
          letterSpacing: "-0.025em",
          whiteSpace: "nowrap",
        }}
      >
        <span style={{ fontWeight: 800, color: shiftColor }}>Shift</span>
        <span style={{ fontWeight: 600, color: coreColor }}>Core</span>
      </div>
      {showTagline && (
        <span
          style={{
            fontSize: "12px",
            color: colorMode === "white" ? "rgba(255,255,255,0.78)" : "var(--color-text-muted)",
            marginTop: variant === "stacked" ? "6px" : "2px",
            fontWeight: 500,
          }}
        >
          Fair, lawful rosters in minutes
        </span>
      )}
    </div>
  );

  return (
    <div
      className={className}
      style={{
        display: "inline-flex",
        flexDirection: variant === "stacked" ? "column" : "row",
        alignItems: "center",
        gap: variant === "stacked" ? "12px" : "10px",
        ...style,
      }}
    >
      <ShiftGridMark size={size} colorMode={colorMode} animated={animated} />
      {wordmark}
    </div>
  );
}
