"use client";
import { PublicKey } from "@solana/web3.js";
import { explorerAddress } from "../../lib/config";
import { short } from "../../lib/format";

export function Stat({ label, value, unit = "USDC", note, tone }: { label: string; value: string; unit?: string; note?: string; tone?: "pos" | "neg" }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className={`stat-value ${tone ?? ""}`}>
        {value}
        {unit && <small>{unit}</small>}
      </span>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

export function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="empty">{children}</p>;
}

export function Addr({ k, label }: { k: PublicKey | string; label?: string }) {
  const s = k.toString();
  return (
    <a className="mono addr" href={explorerAddress(s)} target="_blank" rel="noreferrer" title={s}>
      {label ?? short(s)}
    </a>
  );
}

export function Badge({ kind, children }: { kind: string; children: React.ReactNode }) {
  return <span className={`badge badge-${kind}`}>{children}</span>;
}

export function Progress({ value, max }: { value: number; max: number }) {
  return (
    <span className="progress" aria-label={`${value} of ${max}`}>
      {Array.from({ length: Math.max(max, 1) }, (_, i) => (
        <i key={i} className={i < value ? "on" : ""} />
      ))}
      <small>
        {value}/{max}
      </small>
    </span>
  );
}

export function PageHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
  );
}
