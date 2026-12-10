import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";

const base =
  "press inline-flex items-center justify-center gap-2 rounded-[10px] px-4 py-2.5 font-display text-[0.95rem] font-medium transition-[background-color,color,border-color,opacity] duration-150 disabled:cursor-not-allowed disabled:opacity-45";

const variants = {
  primary: "bg-fg text-bg hover:bg-fg/88",
  accent: "bg-accent text-accent-fg hover:bg-accent/88",
  ghost: "border border-line-strong text-fg hover:bg-fg/5",
  quiet: "text-muted hover:text-fg",
};

type Variant = keyof typeof variants;

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function ButtonLink({ variant = "primary", className = "", ...props }: LinkProps & { variant?: Variant }) {
  return <Link className={`${base} ${variants[variant]} ${className}`} {...props} />;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="font-display text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full rounded-[10px] border border-line-strong bg-cheque px-3 py-2.5 font-display text-base tnum text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none";

export function Notice({ tone = "muted", children }: { tone?: "muted" | "void" | "accent"; children: ReactNode }) {
  const c = tone === "void" ? "border-void/45 text-void" : tone === "accent" ? "border-accent/50 text-fg" : "border-line text-muted";
  return <div className={`rounded-[10px] border px-3.5 py-3 text-sm [overflow-wrap:anywhere] ${c}`}>{children}</div>;
}
