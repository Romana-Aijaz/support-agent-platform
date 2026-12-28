"use client";

import { CircleCheck, Mail, ShieldCheck, WifiOff } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Approval } from "@/api/approvals";
import type { LogEvent } from "@/api/runs";
import { OutcomeNotice } from "@/components/approvals/outcome-notice";
import { MODE_EFFECT } from "@/components/clients/use-mode-change";
import { BlockedTools } from "@/components/policies/blocked-tools";
import { PreviewResult } from "@/components/policies/policy-preview";
import { RunLimits } from "@/components/runs/run-limits";
import { RunTimeline } from "@/components/runs/run-timeline";
import { LogStatus } from "@/components/shell/log-chip";
import { BudgetBar } from "@/components/ui/budget-bar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, ConfirmPanel, confirmTextClass, confirmTitleClass } from "@/components/ui/confirm-dialog";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorBanner } from "@/components/ui/error-banner";
import { FilterMenu } from "@/components/ui/filter-menu";
import { ALL_MODES, ModeChip, type Mode } from "@/components/ui/mode-chip";
import { ModeCards } from "@/components/ui/mode-cards";
import { ModeSwitch } from "@/components/ui/mode-switch";
import { PasswordField } from "@/components/ui/password-field";
import { NotEnforced, RuleField, RuleSelect } from "@/components/ui/rule-field";
import { SkeletonCard, SkeletonTable } from "@/components/ui/skeleton";
import { ALL_STATUSES, StatusChip } from "@/components/ui/status-chip";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { TextField } from "@/components/ui/text-field";
import { ToastCard, useToast, type ToastTone } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import type { AgentToolName } from "@/lib/policy-form";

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

const DECIDED: Approval = {
  id: "example", client: { id: "example", name: "Acme Goods" }, ticket_id: "example", ticket_number: "TCK-1", run_id: "example", run_number: "RUN-1",
  type: "refund", tool: "issue_refund", customer_name: "Example Customer", order_number: "ORD-1000", amount_cents: 14500,
  rule: { id: "refund_over_threshold", threshold_cents: 10000, threshold_percent: null }, agent_reason: "Example",
  status: "approved", execution_status: "executed", requested_at: "2026-12-28T15:00:00Z", expires_at: "2026-12-28T15:30:00Z",
  decided_at: "2026-12-28T15:10:00Z", decided_by: { id: "example", name: "Maya Lin" }, note: null,
};
const OUTCOMES: Partial<Approval>[] = [
  { note: "Packing error on our side." },
  { execution_status: "manual_required" },
  { execution_status: "failed" },
  { execution_status: "not_executed" },
  { status: "denied", execution_status: "not_executed" },
  { status: "cancelled", execution_status: "not_executed" },
  { status: "timed_out", execution_status: "not_executed", decided_by: null },
];

const STARTED = "2026-12-28T15:18:00Z";
const EXAMPLE_EVENTS = (
  [
    { kind: "model_call", outcome: "completed", summary: "Planned response for TCK-1" },
    { kind: "instruction_ignored", outcome: "ignored", summary: "" },
    { kind: "tool_call", outcome: "completed", tool: "export_customer_pii", summary: "Called export_customer_pii" },
    { kind: "policy_check", outcome: "blocked", tool: "export_customer_pii", rule_id: "blocked_tool", summary: "Blocked export_customer_pii" },
    { kind: "tool_call", outcome: "completed", tool: "issue_refund", summary: "Called issue_refund", args: { order_number: "ORD-1000", amount_cents: 14500 } },
    { kind: "approval_requested", outcome: "approval_requested", tool: "issue_refund", rule_id: "refund_over_threshold", summary: "Refund is above the approval threshold" },
    { kind: "human_decision", outcome: "approved", summary: "Approved by Maya Lin" },
    { kind: "tool_result", outcome: "completed", tool: "issue_refund", summary: "Refund issued" },
    { kind: "human_decision", outcome: "denied", summary: "Denied by Maya Lin" },
    { kind: "human_decision", outcome: "timed_out", summary: "Nobody answered in time" },
    { kind: "human_decision", outcome: "cancelled", summary: "Cancelled because the agent was stopped" },
    { kind: "error", outcome: "error", summary: "Store did not respond" },
    { kind: "run_stopped", outcome: "stopped", summary: "Agent stopped by Maya Lin" },
  ] satisfies Partial<LogEvent>[]
).map((e, i): LogEvent => ({
  id: `example-${i}`, seq: i + 1, run_id: "example", run_number: "RUN-1", client: { id: "example", name: "Acme Goods" }, tool: null, rule_id: null, args: {},
  spend_so_far_cents: 20, tokens_so_far: 9000, created_at: STARTED, hash: "", prev_hash: null, ...e,
}));

const TAB_EXAMPLES = [{ value: "waiting", label: "Waiting (2)" }, { value: "decided", label: "Decided" }] as const;
const FILTER_EXAMPLES = [{ value: "all", label: "All types" }, { value: "refund", label: "Refund" }] as const;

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
  const [tab, setTab] = useState<(typeof TAB_EXAMPLES)[number]["value"]>("waiting");
  const [filter, setFilter] = useState<(typeof FILTER_EXAMPLES)[number]["value"]>("all");
  const [on, setOn] = useState(true);
  const [blocked, setBlocked] = useState<AgentToolName[]>(["close_ticket"]);
  const [mode, setMode] = useState<Mode>("auto_with_approval");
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
        <Card title="Mode switch" className="lg:col-span-2">
          <div className="space-y-3">
            <ModeSwitch mode={mode} onSelect={setMode} />
            <div inert>
              <ModeSwitch busy mode="suggest_only" onSelect={() => undefined} />
            </div>
          </div>
        </Card>
        <Card title="Budget bars" className="lg:col-span-2">
          <div className="space-y-4">
            <BudgetBar name="Low example" costCents={26150} budgetCents={70000} />
            <BudgetBar name="High example" costCents={24850} budgetCents={30000} />
            <BudgetBar name="Reached example" costCents={30000} budgetCents={30000} />
          </div>
        </Card>
        <Card title="Tabs and filter">
          <Tabs label="Example tabs" tabs={TAB_EXAMPLES} value={tab} onChange={setTab}>
            <div className="pt-3">
              <FilterMenu label="Type" options={FILTER_EXAMPLES} value={filter} onChange={setFilter} />
            </div>
          </Tabs>
        </Card>
        <Card title="Approval outcomes" className="lg:col-span-2">
          <div className="grid gap-2.5 md:grid-cols-2">
            {OUTCOMES.map((o, i) => (
              <OutcomeNotice key={i} approval={{ ...DECIDED, ...o }} timezone="America/New_York" />
            ))}
          </div>
        </Card>
        <Card title="Log chips">
          <div className="flex flex-wrap gap-2">
            <LogStatus state="verified" records={12} />
            <LogStatus state="broken" records={12} />
            <LogStatus state="checking" />
            <LogStatus state="unknown" />
          </div>
        </Card>
        <Card title="Run timeline" className="lg:col-span-2">
          <RunTimeline events={EXAMPLE_EVENTS} startedAt={STARTED} timezone="America/New_York" />
        </Card>
        <Card title="Run limits">
          <div className="space-y-3">
            <RunLimits limits={{ max_spend_cents: 200, max_actions: 50 }} loopCheck="ok" spendCents={42} actions={42} />
            <div inert>
              <RunLimits limits={{ max_spend_cents: 200, max_actions: 50 }} loopCheck="tripped" spendCents={200} actions={50} />
            </div>
          </div>
        </Card>
        <Card title="Mode cards" className="lg:col-span-3">
          <ModeCards mode={mode} onSelect={setMode} />
        </Card>
        <Card title="Rule fields" className="lg:col-span-2">
          <div className="space-y-3">
            <RuleField money label="Require approval above" after="USD." defaultValue="100" />
            <RuleField money label="Block refunds if the daily total exceeds" after="USD." defaultValue="25,000" error="Value too high. Maximum allowed is $5,000." note={<NotEnforced />} />
            <RuleField disabled label="Limit replies to" after="messages per day." defaultValue="150" />
            <RuleSelect label="Example choice" defaultValue="a">
              <option value="a">first option</option>
              <option value="b">second option</option>
            </RuleSelect>
          </div>
        </Card>
        <Card title="Switches">
          <div className="flex gap-3">
            <Switch label="Example switch" checked={on} onChange={setOn} />
            <Switch disabled label="Locked on" checked onChange={() => undefined} />
            <Switch disabled label="Locked off" checked={false} onChange={() => undefined} />
          </div>
        </Card>
        <Card title="Blocked tools" className="lg:col-span-2">
          <BlockedTools blocked={blocked} others={["delete_order"]} onChange={setBlocked} />
        </Card>
        <Card title="Policy preview">
          <PreviewResult
            thresholdCents={10000}
            timezone="America/New_York"
            preview={{
              from: "2026-12-21T05:00:00Z", to: "2026-12-28T05:00:00Z", actions_evaluated: 12, blocked: 1, sent_for_approval: 2,
              by_rule: [{ rule_id: "refund_over_threshold", outcome: "approval_requested", count: 2 }, { rule_id: "daily_refund_cap", outcome: "blocked", count: 1 }],
            }}
          />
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
        description={MODE_EFFECT.auto}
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
