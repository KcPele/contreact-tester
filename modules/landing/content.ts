import {
  FileCode2,
  MousePointerClick,
  ShieldCheck,
  Wallet,
  Play,
  PenLine,
  type LucideIcon,
} from "lucide-react";

type Feature = {
  icon: LucideIcon;
  title: string;
  description: string;
};

export const FEATURES: Feature[] = [
  {
    icon: FileCode2,
    title: "Dynamic contract UI",
    description:
      "Every function, input and getter is generated straight from the ABI — typed fields, validation, tuples and arrays included. Like Etherscan, but for your unverified staging contracts.",
  },
  {
    icon: MousePointerClick,
    title: "Drag signatures into calls",
    description:
      "Hit Play on a backend endpoint and drag v, r, s, deadline — any response field — onto contract inputs. Replaying the endpoint refreshes every bound value.",
  },
  {
    icon: ShieldCheck,
    title: "SIWE & token auth built in",
    description:
      "Authenticate against protected signature endpoints with Sign-In-With-Ethereum or email and password. The bearer token is stored and attached automatically.",
  },
];

type Step = {
  icon: LucideIcon;
  title: string;
  description: string;
};

export const STEPS: Step[] = [
  {
    icon: FileCode2,
    title: "Register a contract",
    description:
      "Name, address, chain and ABI — up to four contracts side by side.",
  },
  {
    icon: Wallet,
    title: "Connect your wallets",
    description:
      "Multiple browser wallets at once: SIWE as admin, write as a test user.",
  },
  {
    icon: Play,
    title: "Play the backend",
    description:
      "Call your signature endpoint through the built-in proxy — no CORS setup.",
  },
  {
    icon: PenLine,
    title: "Drag, then write",
    description:
      "Drop response fields onto the function inputs and send the transaction.",
  },
];
