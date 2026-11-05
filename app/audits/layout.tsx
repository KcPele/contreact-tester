import { AuditsShell } from "@/modules/audits/shared/audits-shell";

export default function AuditsLayout({ children }: { children: React.ReactNode }) {
  return <AuditsShell>{children}</AuditsShell>;
}
