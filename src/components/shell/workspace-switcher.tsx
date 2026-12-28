"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setSession, switchAgency, type Session } from "@/api/session";
import { agenciesQuery } from "@/api/shell";
import { HOME } from "@/lib/return-to";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "../ui/dropdown-menu";

export function WorkspaceSwitcher({ agency }: { agency: Session["agency"] }) {
  const client = useQueryClient();
  const router = useRouter();
  const agencies = useQuery(agenciesQuery).data?.items ?? [agency];
  const [failed, setFailed] = useState(false);

  const change = async (id: string) => {
    if (id === agency.id) return;
    setFailed(false);
    try {
      const session = await switchAgency(id);
      router.push(HOME); // The page that is open may belong to the previous agency.
      setSession(client, session);
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={`Workspace: ${agency.name}`}
          className="flex h-9.5 w-full cursor-pointer items-center justify-between rounded-lg border border-border bg-canvas px-3 text-sm font-medium"
        >
          <span className="truncate">{agency.name}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0 text-muted" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuRadioGroup value={agency.id} onValueChange={change}>
            {agencies.map((a) => (
              <DropdownMenuRadioItem key={a.id} value={a.id}>
                {a.name}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      {failed && (
        <p role="alert" className="mt-2 text-xs text-danger">
          Could not switch workspace. Try again.
        </p>
      )}
    </>
  );
}
