"use client";

import { CircleCheck, Mail, ShieldCheck, WifiOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import { BudgetBar } from "@/components/ui/budget-bar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, ConfirmPanel, confirmTextClass, confirmTitleClass } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { ALL_MODES, ModeChip } from "@/components/ui/mode-chip";
import { PasswordField } from "@/components/ui/password-field";
import { SkeletonCard, SkeletonTable } from "@/components/ui/skeleton";
import { ALL_STATUSES, StatusChip } from "@/components/ui/status-chip";
import { TextField } from "@/components/ui/text-field";
import { ToastCard, useToast, type ToastTone } from "@/components/ui/toast";
import { cn } from "@/lib/cn";

const SHEET_COLORS = [
  { token: "canvas", name: "Canvas", fill: "bg-canvas" },
  { token: "surface", name: "Surface", fill: "bg-surface" },
  { token: "border", name: "Border", fill: "bg-border" },
  { token: "primary", name: "Primary Indigo", fill: "bg-primary" },
  { token: "success", name: "Success Green", fill: "bg-success" },
  { token: "warning", name: "Warning Amber", fill: "bg-warning" },
  { token: "danger", name: "Danger Red", fill: "bg-danger" },
];
const MORE_COLORS = [
  { token: "primary-strong", name: "Primary strong", fill: "bg-primary-strong" },
  { token: "danger-strong", name: "Danger strong", fill: "bg-danger-strong" },
  { token: "danger-text", name: "Danger text", fill: "bg-danger-text" },
  { token: "raised", name: "Raised", fill: "bg-raised" },
  { token: "muted", name: "Muted", fill: "bg-muted" },
  { token: "fg", name: "Text", fill: "bg-fg" },
];

const TOASTS: { tone: ToastTone; message: string }[] = [
  { tone: "success", message: "Refund of $145.00 approved and logged." },
  { tone: "warning", message: "Waiting for approval: refund exceeds $100 rule." },
  { tone: "danger", message: "Action blocked by policy: refund exceeds daily limit." },
];

const STOP_TITLE = "Stop agent for Acme Goods?";
const STOP_TEXT = "This halts active runs for Acme Goods and blocks all new actions until you resume.";

function Swatches({ colors }: { colors: typeof SHEET_COLORS }) {
  return (
    <ul className="flex flex-wrap gap-2 text-xs">
      {colors.map(({ token, name, fill }) => (
        <li key={token} className="w-21.5">
          <div className={cn("mb-1 h-4.5 rounded-md border border-border", fill)} />
          {/* Read from the stylesheet, so the sheet cannot disagree with tokens.css. */}
          <div
            ref={(el) => {
              if (el) el.textContent = getComputedStyle(el).getPropertyValue(`--color-${token}`).toUpperCase();
            }}
          />
          <div className="whitespace-nowrap text-muted">{name}</div>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, className, children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className={cn("rounded-xl border border-border bg-surface p-3.5", className)}>
      <h2 className="mb-2 text-base font-medium">{title}</h2>
      {children}
    </section>
  );
}

export function DesignSheet() {
  const toast = useToast();
  const [dialog, setDialog] = useState<"stop" | "mode" | "failing" | null>(null);
  const dialogProps = (name: typeof dialog) => ({ open: dialog === name, onOpenChange: (open: boolean) => setDialog(open ? name : null) });

  return (
    <main className="mx-auto max-w-7xl px-7 py-7">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4 border-b border-border pb-5">
        <div className="flex items-center gap-3.5">
          <div className="rounded-lg bg-surface p-2">
            <ShieldCheck aria-hidden className="size-7 text-primary" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">AGENT SEATBELT — UI Component Sheet</h1>
            <p className="text-sm text-muted">Design tokens &amp; foundational components • Dark Navy System</p>
          </div>
        </div>
        <Swatches colors={SHEET_COLORS} />
      </header>

      <section aria-label="Error banner" className="mb-3.5">
        <h2 className="mb-2 text-xs font-medium text-muted uppercase">Error banner</h2>
        <ErrorBanner action={<Button variant="danger-outline">Reconnect Shopify</Button>}>Connection to Shopify failed. The agent has stopped acting until it is fixed.</ErrorBanner>
      </section>

      <div className="grid gap-3.5 lg:grid-cols-3">
        <Card title="Buttons">
          <div className="grid grid-cols-2 gap-2.5">
            <Button>Primary action</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="danger-outline">Danger outline</Button>
            <Button disabled className="col-span-2">
              Disabled
            </Button>
          </div>
        </Card>
        <Card title="Status chips">
          <div className="flex flex-wrap gap-2">
            {ALL_STATUSES.map((status) => (
              <StatusChip key={status} status={status} />
            ))}
          </div>
        </Card>
        <Card title="Form inputs">
          <div className="space-y-2">
            <TextField label="Refund limit (USD)" leading="$" inputMode="numeric" defaultValue="100" />
            <TextField label="Daily refund cap (USD)" leading="$" inputMode="numeric" defaultValue="25,000" error="Value too high. Maximum allowed is $5,000." />
          </div>
        </Card>

        {/* A picture of the dialog. The working ones are under "Try it". */}
        <div inert data-testid="confirm-preview">
          <ConfirmPanel
            destructive
            title={<h2 className={confirmTitleClass}>{STOP_TITLE}</h2>}
            actions={
              <>
                <Button variant="secondary">Cancel</Button>
                <Button variant="danger">Stop agent</Button>
              </>
            }
          >
            <p className={confirmTextClass}>{STOP_TEXT}</p>
          </ConfirmPanel>
        </div>
        <Card title="Toasts">
          <div className="space-y-2">
            {TOASTS.map(({ tone, message }) => (
              <ToastCard key={tone} tone={tone}>
                {message}
              </ToastCard>
            ))}
          </div>
        </Card>
        <Card title="Empty states">
          <div className="space-y-2">
            <EmptyState compact icon={Mail} title="No tickets">
              Incoming support messages will appear here.
            </EmptyState>
            <EmptyState compact icon={CircleCheck} title="No approvals">
              Nothing waiting. The agent is within its rules.
            </EmptyState>
            <EmptyState compact icon={WifiOff} title="No connection">
              Connect Shopify or email to start running.
            </EmptyState>
          </div>
        </Card>

        <Card title="Loading skeleton — Card">
          <SkeletonCard label="Loading card" />
        </Card>
        <Card title="Loading skeleton — Table" className="lg:col-span-2">
          <SkeletonTable label="Loading table" />
        </Card>
      </div>

      <h2 className="mt-10 mb-3.5 text-lg font-semibold">Not on the design sheet</h2>
      <div className="grid gap-3.5 lg:grid-cols-3">
        <Card title="Try it" className="lg:col-span-2">
          <div className="flex flex-wrap gap-2.5">
            <Button variant="danger-outline" onClick={() => setDialog("stop")}>
              Open Stop agent dialog
            </Button>
            <Button variant="secondary" onClick={() => setDialog("mode")}>
              Open looser mode dialog
            </Button>
            <Button variant="secondary" onClick={() => setDialog("failing")}>
              Open failing dialog
            </Button>
            <Dialog title="Information dialog" trigger={<Button variant="secondary">Open information dialog</Button>}>
              For a message with nothing to decide.
            </Dialog>
            {TOASTS.map(({ tone, message }) => (
              <Button key={tone} variant="secondary" onClick={() => toast(tone, message)}>
                Show {tone} toast
              </Button>
            ))}
          </div>
        </Card>
        <Card title="More inputs">
          <div className="space-y-2">
            <TextField label="Disabled field" disabled defaultValue="Read only" />
            <PasswordField label="Password field" autoComplete="off" />
          </div>
        </Card>
        <Card title="More tokens" className="lg:col-span-2">
          <Swatches colors={MORE_COLORS} />
        </Card>
        <Card title="Mode chips">
          <div className="flex flex-wrap gap-2">
            {ALL_MODES.map((mode) => (
              <ModeChip key={mode} mode={mode} />
            ))}
          </div>
        </Card>
        <Card title="Budget bars" className="lg:col-span-2">
          <div className="space-y-4">
            <BudgetBar name="Low example" costCents={26150} budgetCents={70000} />
            <BudgetBar name="High example" costCents={24850} budgetCents={30000} />
            <BudgetBar name="Reached example" costCents={30000} budgetCents={30000} />
          </div>
        </Card>
        <Card title="Full empty state">
          <EmptyState icon={Mail} title="No tickets yet">
            Incoming support messages will appear here.
          </EmptyState>
        </Card>
      </div>

      <ConfirmDialog
        {...dialogProps("stop")}
        destructive
        title={STOP_TITLE}
        description={STOP_TEXT}
        confirmLabel="Stop agent"
        onConfirm={() => toast("success", "Agent stopped for Acme Goods.")}
      />
      <ConfirmDialog
        {...dialogProps("mode")}
        title="Switch Acme Goods to Auto?"
        description="The agent will send replies and issue refunds within its rules without waiting for a person."
        confirmLabel="Switch to Auto"
        onConfirm={() => toast("success", "Acme Goods is now in Auto mode.")}
      />
      <ConfirmDialog
        {...dialogProps("failing")}
        destructive
        title={STOP_TITLE}
        description={STOP_TEXT}
        confirmLabel="Stop agent"
        onConfirm={() => Promise.reject(new Error("Example failure"))}
      />
    </main>
  );
}
