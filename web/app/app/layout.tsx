import type { Metadata } from "next";
import Providers from "../../components/app/Providers";
import Shell from "../../components/app/Shell";
import "../../app.css";

export const metadata: Metadata = {
  title: "Flowdren · Treasury",
  description: "Governed prediction-market treasury on Solana.",
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <Shell>{children}</Shell>
    </Providers>
  );
}
