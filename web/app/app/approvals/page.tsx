"use client";
import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useTreasury } from "../../../components/app/treasury";
import { RequireTreasury, isExpired } from "../../../components/app/common";
import ProposalCard from "../../../components/app/ProposalCard";
import { Empty, PageHead } from "../../../components/app/ui";
import { Proposal, votePda } from "../../../lib/flowdren";
import { variant } from "../../../lib/format";

export default function ApprovalsPage() {
  return (
    <>
      <PageHead title="Approvals" sub="Pending proposals awaiting your decision. Votes are on-chain accounts; each approver can vote once." />
      <RequireTreasury>
        <Queue />
      </RequireTreasury>
    </>
  );
}

function Queue() {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const { snapshot, role } = useTreasury();
  const [todo, setTodo] = useState<Proposal[] | null>(null);

  useEffect(() => {
    if (!snapshot || !publicKey) return;
    const pending = snapshot.proposals.filter(
      (p) => variant(p.account.status) === "pending" && !isExpired(p) && p.account.configVersion === snapshot.state.configVersion
    );
    // A vote account's existence means this wallet already voted.
    connection
      .getMultipleAccountsInfo(pending.map((p) => votePda(p.publicKey, publicKey)))
      .then((infos) => setTodo(pending.filter((_, i) => !infos[i])));
  }, [connection, snapshot, publicKey]);

  if (!publicKey) return <Empty>Connect an approver wallet to see proposals awaiting your vote.</Empty>;
  if (!role.approver) return <Empty>The connected wallet is not an approver of this treasury.</Empty>;
  if (!todo) return <Empty>Checking your votes…</Empty>;
  if (!todo.length) return <Empty>Nothing awaits your decision.</Empty>;
  return <>{todo.map((p) => <ProposalCard key={p.publicKey.toBase58()} p={p} />)}</>;
}
