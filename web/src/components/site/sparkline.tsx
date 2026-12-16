// Kartadagi kichik 30 kunlik chiziq (bezak — aniq qiymatlar valyuta sahifasidagi grafik va jadvalda).
// Bitta seriya, 2px chiziq, oxirgi nuqtada marker; ekran o'quvchidan yashiriladi.
export function Sparkline({ values, className = "" }: { values: number[]; className?: string }) {
  if (values.length < 2) return null;
  const width = 120;
  const height = 36;
  const pad = 4;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => {
    const x = pad + (index / (values.length - 1)) * (width - pad * 2);
    const y = pad + (1 - (value - min) / span) * (height - pad * 2);
    return [x, y] as const;
  });
  const path = points.map(([x, y], index) => `${index ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [lastX, lastY] = points[points.length - 1];
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={`h-9 w-28 text-[#257de0] dark:text-[#338ced] ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <path d={`${path} L${lastX.toFixed(1)} ${height} L${points[0][0].toFixed(1)} ${height} Z`} fill="currentColor" opacity="0.1" />
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={lastX} cy={lastY} r="4" fill="currentColor" stroke="var(--surface)" strokeWidth="2" />
    </svg>
  );
}
