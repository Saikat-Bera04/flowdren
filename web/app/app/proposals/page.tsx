"use client";
import { useState } from "react";
import Link from "next/link";
import { useTreasury } from "../../../components/app/treasury";
import { RequireTreasury, isOpen } from "../../../components/app/common";
import ProposalCard from "../../../components/app/ProposalCard";
import { Empty, PageHead } from "../../../components/app/ui";

export default function ProposalsPage() {
  return (
    <>
      <PageHead title="Trade Proposals" sub="Every proposal is an on-chain account. Approval counts, status and execution results are read from Solana." />
      <RequireTreasury>
        <List />
      </RequireTreasury>
    </>
  );
}

function List() {
  const { snapshot } = useTreasury();
  const [filter, setFilter] = useState<"open" | "all">("open");
  if (!snapshot) return null;
  const list = filter === "open" ? snapshot.proposals.filter(isOpen) : snapshot.proposals;
  return (
    <>
      <div className="seg small-seg">
        <button className={filter === "open" ? "on" : ""} onClick={() => setFilter("open")}>Open</button>
        <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All ({snapshot.proposals.length})</button>
      </div>
      {list.length === 0 ? (
        <Empty>
          No {filter === "open" ? "open " : ""}proposals. Start one from <Link href="/app/markets">Prediction Markets</Link>.
        </Empty>
      ) : (
        list.map((p) => <ProposalCard key={p.publicKey.toBase58()} p={p} />)
      )}
    </>
  );
}
