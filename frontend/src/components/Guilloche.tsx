import { useMemo } from "react";

function band(width: number, height: number, lines: number): string[] {
  const out: string[] = [];
  const mid = height / 2;
  for (let i = 0; i < lines; i++) {
    const phase = (i / lines) * Math.PI * 2;
    let d = "";
    for (let x = 0; x <= width; x += 4) {
      const t = (x / width) * Math.PI * 2;
      const y =
        mid +
        Math.sin(t * 6 + phase) * height * 0.28 +
        Math.sin(t * 15 - phase * 2) * height * 0.08;
      d += `${x === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    out.push(d);
  }
  return out;
}

function rosette(cx: number, cy: number, R: number, r: number, d: number): string {
  let path = "";
  const steps = 1400;
  const turns = r / gcd(R, r);
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2 * turns;
    const x = cx + (R - r) * Math.cos(t) + d * Math.cos(((R - r) / r) * t);
    const y = cy + (R - r) * Math.sin(t) - d * Math.sin(((R - r) / r) * t);
    path += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return path;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Security-paper linework: phase-shifted waves and a rosette, drawn as geometry. */
export function Guilloche({ className = "", rosetteAt = 0.84 }: { className?: string; rosetteAt?: number }) {
  const { waves, rose } = useMemo(
    () => ({ waves: band(1000, 120, 14), rose: rosette(1000 * rosetteAt, 210, 96, 36, 58) }),
    [rosetteAt],
  );
  return (
    <svg
      viewBox="0 0 1000 420"
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
      aria-hidden
    >
      <g fill="none" stroke="var(--guilloche)" strokeWidth={0.7}>
        {waves.map((d, i) => (
          <path key={i} d={d} transform="translate(0 290)" />
        ))}
        <path d={rose} />
      </g>
    </svg>
  );
}
