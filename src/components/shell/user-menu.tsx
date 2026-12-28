"use client";

import { ChevronsUpDown, LogOut } from "lucide-react";
import { useState } from "react";
import type { Session } from "@/api/session";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "../ui/dropdown-menu";

const ROLE = { admin: "Agency Admin", approver: "Approver" };
const initials = (name: string): string => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export function UserMenu({ session: { user }, onSignOut }: { session: Session; onSignOut: () => Promise<void> }) {
  const [failed, setFailed] = useState(false);
  return (
    <>
      {failed && (
        <p role="alert" className="mb-2 px-2 text-xs text-danger">
          Could not sign out. You are still signed in. Try again.
        </p>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Account: ${user.name}`} className="flex w-full cursor-pointer items-center gap-3 rounded-lg p-2 text-left hover:bg-raised">
          <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-raised text-sm font-medium">
            {initials(user.name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{user.name}</span>
            <span className="block text-xs text-muted">{ROLE[user.role]}</span>
          </span>
          <ChevronsUpDown aria-hidden className="size-4 shrink-0 text-muted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top">
          <p className="truncate px-3 py-2 text-xs text-muted">{user.email}</p>
          <DropdownMenuItem
            onSelect={() => {
              setFailed(false);
              onSignOut().catch(() => setFailed(true));
            }}
          >
            <LogOut aria-hidden className="size-4 text-muted" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
