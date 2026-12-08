import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Flowdren · Govern the capital. Trade the outcomes.",
  description: "Programmable treasury governance for Solana prediction markets. On-chain proposals, multi-approver execution through PREDICT, verifiable accounting.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
