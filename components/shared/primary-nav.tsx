"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { THEMES } from "./theme-toggle";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Workbench", matches: ["/dashboard", "/contract"] },
  { href: "/backends", label: "Backends", matches: ["/backends"] },
  { href: "/testing", label: "Testing", matches: ["/testing"] },
  { href: "/audits", label: "Audits", matches: ["/audits"] },
  { href: "/automations", label: "Automations", matches: ["/automations"] },
  { href: "/docs", label: "Docs", matches: ["/docs"] },
] as const;

function isActive(pathname: string, matches: readonly string[]) {
  return matches.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export function PrimaryNav() {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();

  return (
    <>
      <nav
        aria-label="Primary navigation"
        className="hidden items-center gap-4 text-sm whitespace-nowrap text-muted-foreground md:flex lg:gap-5"
      >
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item.matches);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "transition-colors duration-150 hover:text-foreground",
                active && "font-medium text-foreground"
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className="md:hidden"
            aria-label="Open navigation"
          >
            <Menu />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-44">
          {NAV_ITEMS.map((item) => (
            <DropdownMenuItem key={item.href} asChild>
              <Link
                href={item.href}
                aria-current={
                  isActive(pathname, item.matches) ? "page" : undefined
                }
                className={cn(
                  isActive(pathname, item.matches) &&
                    "font-medium text-foreground"
                )}
              >
                {item.label}
              </Link>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
            {THEMES.map(({ value, label, icon: Icon }) => (
              <DropdownMenuRadioItem key={value} value={value}>
                <Icon /> {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
