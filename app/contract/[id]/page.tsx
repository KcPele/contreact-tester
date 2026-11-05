import { ContractView } from "@/modules/contract/contract-view";
import { pageMetadata } from "@/lib/seo/site";

export const metadata = pageMetadata({
  title: "Contract",
  description: "Interact with a smart contract from its ABI and bind backend responses to its inputs.",
  path: "/contract",
  noIndex: true,
});


export default async function ContractPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ContractView id={id} />;
}
