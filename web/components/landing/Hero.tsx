"use client";
import Link from "next/link";
import { useState } from "react";
import { Landmark, Menu, X } from "lucide-react";
import { CLUSTER, FLOWDREN_PROGRAM_ID } from "../../lib/config";

const EASE_IO = "ease-[cubic-bezier(0.76,0,0.24,1)]";

const NAV = [
  { number: "01", label: "TREASURY", href: "/app/treasury", delay: 350 },
  { number: "02", label: "PREDICTION_MARKETS", href: "/app/markets", delay: 450 },
  { number: "03", label: "TRADE_PROPOSALS", href: "/app/proposals", delay: 550 },
  { number: "04", label: "GOVERNANCE", href: "/app/settings", delay: 650 },
];

// Real facts only: no wallet is connected on the landing page, so the strip
// shows the program and network instead of a fake wallet session.
const program = FLOWDREN_PROGRAM_ID.toBase58();
const PROGRAM_SHORT = `${program.slice(0, 4)}...${program.slice(-4)}`;
const NETWORK = CLUSTER === "mainnet-beta" ? "MAINNET" : CLUSTER === "devnet" ? "DEVNET" : "LOCALNET";
const STATUS = CLUSTER === "mainnet-beta" ? "LIVE" : `${NETWORK}_BETA`;

function NavItem({ number, label, href, delay }: { number: string; label: string; href: string; delay: number }) {
  return (
    <div className="flex items-center gap-[3px] anim-fade-up" style={{ animationDelay: `${delay}ms` }}>
      <span className="font-manrope text-[#AFDDFF]/80 text-[13px] leading-[15.6px]">{number}.</span>
      <Link href={href} className="font-manrope text-white text-[13px] leading-[15.6px] cursor-pointer hover:text-[#AFDDFF] transition-colors">
        {label}
      </Link>
    </div>
  );
}

function StatusChip() {
  return <span className="font-manrope bg-[#AFDDFF] rounded-[3px] px-[5px] py-[2px] text-black text-[13px] leading-[15.6px]">{STATUS}</span>;
}

function GridLines() {
  const verticalPositions = ["12.6%", "37.5%", "61.9%", "86.2%"];
  const horizontalPositions = ["32.7%", "71.4%"];
  return (
    <>
      {verticalPositions.map((left, i) => (
        <div key={`v${i}`} className="absolute top-0 h-full w-px bg-white/[0.04] anim-grid-v" style={{ left, animationDelay: `${600 + i * 100}ms` }} />
      ))}
      {horizontalPositions.map((top, i) => (
        <div key={`h${i}`} className="absolute left-0 w-full h-px bg-white/[0.04] anim-grid-h" style={{ top, animationDelay: `${800 + i * 150}ms` }} />
      ))}
      {horizontalPositions.map((top, hi) =>
        verticalPositions.map((left, vi) => (
          <div key={`p${hi}${vi}`} className="absolute anim-scale-in" style={{ top, left, animationDelay: `${1000 + (hi * 4 + vi) * 80}ms` }}>
            <div className="absolute w-[10px] h-px bg-white/70 -translate-x-1/2 -translate-y-1/2" />
            <div className="absolute w-px h-[10px] bg-white/70 -translate-x-1/2 -translate-y-1/2" />
          </div>
        ))
      )}
    </>
  );
}

function ConnectorLine({ x1, y1, x2, y2, delay }: { x1: string; y1: string; x2: string; y2: string; delay: number }) {
  return (
    <svg className="absolute inset-0 w-full h-full pointer-events-none anim-fade-in" style={{ animationDelay: `${delay}ms` }}>
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(255,255,255,0.25)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const SQUARE = "absolute w-[80px] h-[80px] lg:w-[100px] lg:h-[100px] border border-white/80 anim-scale-in";
const TITLE = "font-manrope text-white text-[13px] leading-[15.6px] whitespace-nowrap";
const DESC = "font-manrope text-white/50 text-[11px] leading-[14px] mt-[4px]";

/** The three on-chain pieces of a Flowdren trade, in the order a trade flows through them. */
function CentralNodes() {
  return (
    <div className="absolute inset-0 pointer-events-none hidden md:block">
      <div className={`${SQUARE} top-[27%] left-[60%]`} style={{ animationDelay: "1500ms" }} />
      <div className="absolute top-[11%] left-[26%] anim-slide-left" style={{ animationDelay: "1100ms" }}>
        <span className={TITLE}>[ TREASURY_PDA ]</span>
        <p className={`${DESC} max-w-[160px]`}>Program-owned vault holding USDC and outcome tokens.</p>
      </div>

      <div className={`${SQUARE} top-[58%] left-[32%]`} style={{ animationDelay: "1800ms" }} />
      <div className="absolute top-[76%] left-[3%] anim-slide-left" style={{ animationDelay: "1400ms" }}>
        <span className={TITLE}>[ APPROVER_QUORUM ]</span>
        <p className={`${DESC} max-w-[160px]`}>On-chain votes. Below threshold, execution is refused.</p>
      </div>

      <div className={`${SQUARE} top-[63%] left-[50%]`} style={{ animationDelay: "2100ms" }} />
      <div className="absolute top-[50%] left-[78%] anim-slide-right" style={{ animationDelay: "1700ms" }}>
        <span className={TITLE}>[ PREDICT_CPI ]</span>
        <p className={`${DESC} max-w-[180px]`}>Approved trades settle atomically through the pm-AMM.</p>
      </div>

      <ConnectorLine x1="38%" y1="14%" x2="52%" y2="14%" delay={1200} />
      <ConnectorLine x1="52%" y1="14%" x2="60%" y2="27%" delay={1400} />
      <ConnectorLine x1="32%" y1="58%" x2="20%" y2="74%" delay={1500} />
      <ConnectorLine x1="20%" y1="74%" x2="6%" y2="74%" delay={1700} />
      <ConnectorLine x1="78%" y1="53%" x2="63%" y2="53%" delay={1800} />
      <ConnectorLine x1="63%" y1="53%" x2="50%" y2="63%" delay={2000} />
    </div>
  );
}

export default function Hero() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <section className="lumen-root relative w-full h-screen overflow-hidden bg-black">
      {/* Fonts: React hoists these into <head>. */}
      <link rel="stylesheet" precedence="default" href="https://db.onlinewebfonts.com/c/ca3d10781128664daddf89bf2e2d1305?family=Graphik+LCG+Regular+Regular" />
      <link rel="stylesheet" precedence="default" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500&display=swap" />

      <video
        className="absolute inset-0 w-full h-full object-cover anim-fade-in"
        src="https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260813_115057_94c3699b-0fd1-4124-bcf3-3626bb8c1f77.mp4"
        autoPlay
        muted
        loop
        playsInline
      />

      <div className="relative z-10 w-full h-full">
        {/* ── Navigation ─────────────────────────────────────────────── */}
        <nav className="absolute top-0 left-0 w-full flex items-center px-5 md:px-[35px] py-5 md:py-[27px]">
          <div className="flex items-center gap-[40px]">
            <Link href="/" className="font-graphik text-white text-[18px] md:text-[21px] leading-[21px] whitespace-nowrap anim-fade-up" style={{ animationDelay: "200ms" }}>
              FLOWDREN // TREASURY
            </Link>
            <div className="hidden lg:flex items-center gap-[40px]">
              {NAV.map((n) => (
                <NavItem key={n.number} {...n} />
              ))}
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-[12px] ml-auto anim-slide-right" style={{ animationDelay: "600ms" }}>
            <Landmark className="w-[15px] h-[15px] text-white" strokeWidth={1.5} />
            <span className="font-manrope text-white text-[13px] leading-[15.6px]" title={`Flowdren program ${program}`}>{PROGRAM_SHORT}</span>
            <span className="font-manrope text-[#AFDDFF] text-[13px] leading-[15.6px]">[ {NETWORK} ]</span>
            <span className="font-manrope text-white text-[13px] leading-[15.6px] ml-[20px]">STATUS:</span>
            <StatusChip />
          </div>

          <button
            className="lg:hidden ml-auto relative w-[40px] h-[40px] flex items-center justify-center anim-fade-in"
            style={{ animationDelay: "400ms" }}
            aria-label="Toggle menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            <span className={`absolute transition-all duration-300 ${EASE_IO} ${menuOpen ? "opacity-0 rotate-90 scale-50" : "opacity-100 rotate-0 scale-100"}`}>
              <Menu className="w-[22px] h-[22px] text-white" strokeWidth={1.5} />
            </span>
            <span className={`absolute transition-all duration-300 ${EASE_IO} ${menuOpen ? "opacity-100 rotate-0 scale-100" : "opacity-0 -rotate-90 scale-50"}`}>
              <X className="w-[22px] h-[22px] text-white" strokeWidth={1.5} />
            </span>
          </button>
        </nav>

        {/* ── Mobile menu ────────────────────────────────────────────── */}
        <div className={`fixed inset-0 z-50 lg:hidden transition-all duration-500 ${EASE_IO} ${menuOpen ? "visible" : "invisible"}`}>
          <div
            className={`absolute inset-0 bg-black/90 backdrop-blur-md transition-opacity duration-500 ${EASE_IO} ${menuOpen ? "opacity-100" : "opacity-0"}`}
            onClick={() => setMenuOpen(false)}
          />
          <div className={`relative h-full flex flex-col px-5 pt-24 pb-10 transition-all duration-500 ${EASE_IO} ${menuOpen ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-4"}`}>
            <button className="absolute top-5 right-5 w-[40px] h-[40px] flex items-center justify-center" aria-label="Close menu" onClick={() => setMenuOpen(false)}>
              <X className="w-[22px] h-[22px] text-white" strokeWidth={1.5} />
            </button>
            <div className="flex flex-col gap-8">
              {NAV.map((n, i) => (
                <div
                  key={n.number}
                  className={`transition-all duration-500 ${EASE_IO} ${menuOpen ? "opacity-100 translate-x-0" : "opacity-0 -translate-x-6"}`}
                  style={{ transitionDelay: menuOpen ? `${150 + i * 75}ms` : "0ms" }}
                >
                  <Link href={n.href} className="flex items-center gap-3" onClick={() => setMenuOpen(false)}>
                    <span className="font-manrope text-[#AFDDFF]/80 text-[14px] leading-[1]">{n.number}.</span>
                    <span className="font-manrope text-white text-[28px] leading-[1.2] tracking-tight">{n.label}</span>
                  </Link>
                </div>
              ))}
            </div>
            <div
              className={`mt-auto pt-10 border-t border-white/10 transition-all duration-500 ${EASE_IO} ${menuOpen ? "opacity-100 translate-y-0" : "opacity-0 translate-y-4"}`}
              style={{ transitionDelay: menuOpen ? "450ms" : "0ms" }}
            >
              <div className="flex items-center gap-[10px] mb-3">
                <Landmark className="w-[15px] h-[15px] text-white" strokeWidth={1.5} />
                <span className="font-manrope text-white text-[13px] leading-[15.6px]">{PROGRAM_SHORT}</span>
                <span className="font-manrope text-[#AFDDFF] text-[13px] leading-[15.6px]">[ {NETWORK} ]</span>
              </div>
              <div className="flex items-center gap-[8px]">
                <span className="font-manrope text-white text-[13px] leading-[15.6px]">STATUS:</span>
                <StatusChip />
              </div>
            </div>
          </div>
        </div>

        {/* ── Heading ────────────────────────────────────────────────── */}
        <h1
          className="font-graphik text-white font-normal leading-[1em] absolute anim-fade-up text-[32px] sm:text-[48px] md:text-[68px] top-[140px] sm:top-[160px] md:top-[178px] left-5 md:left-[35px] max-w-[300px] sm:max-w-[420px] md:max-w-[554px]"
          style={{ animationDelay: "400ms" }}
        >
          Govern the Capital. Trade the Outcomes.
        </h1>

        <GridLines />
        <CentralNodes />

        {/* ── Bottom row ─────────────────────────────────────────────── */}
        <div className="absolute bottom-5 md:bottom-[35px] left-5 md:left-[35px] right-5 md:right-[35px] flex flex-col md:flex-row items-start md:items-end justify-between gap-5 md:gap-0">
          <Link
            href="/app"
            className="bg-[#AFDDFF] px-[16px] md:px-[20px] py-[10px] md:py-[12px] flex items-center gap-[10px] hover:bg-[#c8e8ff] transition-colors anim-fade-up"
            style={{ animationDelay: "900ms" }}
          >
            <span className="text-black text-[16px] leading-none">&#10022;</span>
            <span className="font-manrope text-black text-[12px] md:text-[13px] leading-[15.6px] uppercase tracking-wide">Open Treasury App</span>
          </Link>

          <div className="relative max-w-[280px] hidden sm:block anim-slide-right" style={{ animationDelay: "1100ms" }}>
            <span className="font-manrope text-black text-[13px] leading-[15.6px] bg-[#AFDDFF] px-[6px] py-[2px] inline-block mb-[10px]">
              NOT A WALLET — A GOVERNED TREASURY
            </span>
            <div className="relative p-[20px]">
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 280 168" preserveAspectRatio="none">
                <polygon points="0.5,0.5 279.5,0.5 279.5,167.5 30,167.5 0.5,137.5" fill="none" stroke="#AFDDFF" strokeWidth="1" vectorEffect="non-scaling-stroke" />
              </svg>
              <p className="relative font-manrope text-white text-[13px] leading-[18px] mb-[18px]">
                Pool USDC, propose positions on PREDICT markets, and execute only what your approvers sign off on. Enforced by the program, not a dashboard.
              </p>
              <Link href="/app/markets" className="relative block font-manrope text-[#AFDDFF] text-[13px] leading-[15.6px] cursor-pointer hover:underline">
                VIEW_LIVE_MARKETS
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
