import { Clock, FileCode2, FlaskConical, Globe, Lock, PackageSearch, Radar, ScanEye, type LucideIcon } from "lucide-react";
import type { AutomationType } from "@/lib/automations/types";

export const TYPE_ICON: Record<AutomationType, LucideIcon> = {
  "security-scan": Radar,
  "frontend-audit": Globe,
  uptime: Clock,
  "ssl-expiry": Lock,
  "header-watch": ScanEye,
  "test-suite": FlaskConical,
  "spec-audit": FileCode2,
  "dependency-audit": PackageSearch,
};

export const INTERVAL_OPTIONS = [
  { value: 5, label: "Every 5 minutes" },
  { value: 15, label: "Every 15 minutes" },
  { value: 60, label: "Hourly" },
  { value: 360, label: "Every 6 hours" },
  { value: 1_440, label: "Daily" },
  { value: 10_080, label: "Weekly" },
];
