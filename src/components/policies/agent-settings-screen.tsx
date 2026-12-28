"use client";

import { Plus, X } from "lucide-react";
import { useId, useRef } from "react";
import { useFieldArray, useWatch } from "react-hook-form";
import type { components } from "@/api/schema";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/format";
import { agentSchema, agentToForm, pickAgent, TOOL_LABELS, type AgentInput, type AgentSettings, type AgentToolName, type PolicySettings } from "@/lib/policy-form";
import { GUIDANCE_MAX } from "@/lib/policy-limits";
import { useModeChange } from "../clients/use-mode-change";
import { Button } from "../ui/button";
import { ErrorBanner } from "../ui/error-banner";
import { ModeCards } from "../ui/mode-cards";
import type { Mode } from "../ui/mode-chip";
import { Pill, type Tone } from "../ui/status-chip";
import { Switch } from "../ui/switch";
import { ReadOnlyNote, Section, SettingsHeader, SettingsPage, type SettingsProps } from "./settings-page";
import { usePolicyForm, type FormPart } from "./use-policy-form";

const AGENT: FormPart<AgentInput, AgentSettings> = { schema: agentSchema, pick: pickAgent, toForm: agentToForm, noun: "Agent settings" };

const RISKS: Record<components["schemas"]["ToolRisk"], { label: string; tone: Tone }> = {
  read_only: { label: "Read-only", tone: "green" },
  customer_visible: { label: "Customer-visible", tone: "amber" },
  spends_money: { label: "Spends money", tone: "red" },
};

/** What the mode and the saved rules say about a tool that is turned on. The stricter one wins. */
function toolRule(name: AgentToolName, s: PolicySettings, mode: Mode): string {
  if (name === "issue_refund" || name === "send_reply") {
    if (mode === "suggest_only") return "Not run in this mode";
    if (mode === "auto_with_approval") return "Approval required";
  }
  if (name === "issue_refund") return `Approval required over ${formatMoney(s.refund_approval_threshold_cents, { hideZeroCents: true })}`;
  if (name === "send_reply" && s.reply_approval === "always") return "Approval required";
  if (name === "send_reply" && s.reply_approval === "low_confidence") return "Approval if low confidence (not enforced yet)";
  return "Allowed automatically";
}

/** Where a mode is stricter than the rules in Policies & Rules. */
const MODE_NOTE: Partial<Record<Mode, string>> = {
  suggest_only: "In Suggest only mode the agent only writes drafts, whatever these rules allow.",
  auto_with_approval: "In Auto with approval mode every reply and every refund waits for approval, whatever the rules allow.",
};

function Tools({ policy, enabled, mode, disabled, error, onChange }: { policy: SettingsProps["policy"]; enabled: AgentToolName[]; mode: Mode; disabled: boolean; error: string | undefined; onChange: (next: AgentToolName[]) => void }) {
  const { settings, tools } = policy;
  // In the order the policy holds them, so turning a tool off and on again is not a change.
  const set = (name: AgentToolName, on: boolean) => {
    const next = on ? [...enabled, name] : enabled.filter((t) => t !== name);
    const saved = settings.enabled_tools;
    onChange([...saved.filter((t) => next.includes(t)), ...next.filter((t) => !saved.includes(t))]);
  };
  return (
    <section aria-label="Agent tools" className="min-w-0 rounded-xl border border-border bg-surface">
      <h2 className="px-4.5 py-4 text-base font-semibold">Agent tools ({tools.length})</h2>
      <table className="w-full text-left text-sm">
        <thead className="bg-raised text-xs text-muted uppercase">
          <tr>
            {["Tool", "Enabled", "Risk level", "Policy rule"].map((h) => (
              <th key={h} scope="col" className="px-2.5 py-2.5 font-medium first:pl-4.5 last:pr-4.5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tools.map(({ name, risk }) => {
            const blocked = settings.blocked_tools.includes(name);
            const on = enabled.includes(name) && !blocked;
            return (
              <tr key={name} className="border-t border-border">
                <th scope="row" className="py-2.5 pr-2.5 pl-4.5 font-normal whitespace-nowrap">
                  {TOOL_LABELS[name]}
                </th>
                <td className="px-2.5 py-2.5">
                  <Switch label={TOOL_LABELS[name]} checked={on} disabled={disabled || blocked} onChange={(next) => set(name, next)} />
                </td>
                <td className="px-2.5 py-2.5">
                  <Pill tone={RISKS[risk].tone}>{RISKS[risk].label}</Pill>
                </td>
                <td className="py-2.5 pr-4.5 pl-2.5">{blocked ? "Blocked in Policies & Rules" : on ? toolRule(name, settings, mode) : "Turned off"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {(MODE_NOTE[mode] || error) && (
        <div className="border-t border-border px-4.5 py-3 text-sm">
          {MODE_NOTE[mode] && <p className="text-muted">{MODE_NOTE[mode]}</p>}
          {error && (
            <p role="alert" className="text-danger-text">
              {error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

const CONTROL = "w-full rounded-lg border border-border bg-canvas px-3 text-sm text-fg disabled:cursor-not-allowed disabled:bg-raised disabled:text-muted";
const FieldError = ({ id, children }: { id: string; children: string | undefined }) =>
  children ? (
    <p id={id} className="mt-1.5 text-sm text-danger-text">
      {children}
    </p>
  ) : null;

function ModeSection({ client, canEdit }: Pick<SettingsProps, "client" | "canEdit">) {
  const { select, saving, dialog } = useModeChange(client);
  return (
    <Section title="Execution mode" className="mb-4.5 rounded-xl border border-border bg-surface px-4.5 py-4">
      <ModeCards mode={client.mode} busy={saving} disabled={!canEdit} onSelect={(next) => void select(next)} />
      {canEdit && <p className="mt-3 text-xs text-muted">A mode change is saved at once. A less strict mode asks you to confirm.</p>}
      {dialog}
    </Section>
  );
}

function AgentForm({ policy, client, canEdit }: SettingsProps) {
  const { form, submit, canSave, saveError, discard } = usePolicyForm(AGENT, policy, client);
  const { register, control, setValue, formState } = form;
  const { errors, isDirty } = formState;
  const enabled = useWatch({ control, name: "enabled_tools" });
  const guidance = useFieldArray({ control, name: "guidance" });
  const add = useRef<HTMLButtonElement>(null);
  const id = useId();
  const model = policy.settings.model_id;

  return (
    <>
      <SettingsHeader path="/agent-settings" client={client} subtitle={`Mode, tools and guidance for ${client.name}.`} />
      {!canEdit && <ReadOnlyNote />}
      <ModeSection client={client} canEdit={canEdit} />
      <form noValidate onSubmit={submit}>
        <fieldset disabled={!canEdit} className="grid min-w-0 items-start gap-4.5 lg:grid-cols-[1.35fr_1fr]">
          <legend className="sr-only">Settings for {client.name}</legend>
          <Tools
            policy={policy}
            enabled={enabled}
            mode={client.mode}
            disabled={!canEdit}
            error={errors.enabled_tools?.message}
            onChange={(next) => setValue("enabled_tools", next, { shouldDirty: true })}
          />
          <Section title="Model, tone and guidance">
            <div className="space-y-4 text-sm">
              <div>
                <label htmlFor={`${id}-model`} className="mb-2 block font-medium">
                  Model
                </label>
                <select id={`${id}-model`} aria-invalid={!!errors.model_id} aria-describedby={errors.model_id && `${id}-model-error`} className={cn(CONTROL, "h-9 cursor-pointer", errors.model_id && "border-danger")} {...register("model_id")}>
                  {policy.available_models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  {!policy.available_models.some((m) => m.id === model) && <option value={model}>{model} (no longer available)</option>}
                </select>
                <FieldError id={`${id}-model-error`}>{errors.model_id?.message}</FieldError>
              </div>
              <div>
                <label htmlFor={`${id}-tone`} className="mb-2 block font-medium">
                  Tone of voice
                </label>
                <textarea id={`${id}-tone`} rows={3} aria-invalid={!!errors.tone} aria-describedby={errors.tone && `${id}-tone-error`} className={cn(CONTROL, "py-2", errors.tone && "border-danger")} {...register("tone")} />
                <FieldError id={`${id}-tone-error`}>{errors.tone?.message}</FieldError>
              </div>
              <div role="group" aria-labelledby={`${id}-guidance`}>
                <div className="flex items-center justify-between gap-3">
                  <h3 id={`${id}-guidance`} className="font-medium">
                    Guidance for the agent
                  </h3>
                  <button
                    ref={add}
                    type="button"
                    disabled={!canEdit || guidance.fields.length >= GUIDANCE_MAX}
                    onClick={() => guidance.append({ text: "" })}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md font-medium text-primary hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
                  >
                    <Plus aria-hidden className="size-4" />
                    Add guidance
                  </button>
                </div>
                <p className="mt-0.5 mb-2.5 text-xs text-muted">Instructions the model is asked to follow. They are not enforced limits. Set those in Policies &amp; Rules.</p>
                {guidance.fields.length === 0 && <p className="text-muted">No guidance yet.</p>}
                <ul className="space-y-2">
                  {guidance.fields.map((row, i) => {
                    const error = errors.guidance?.[i]?.text?.message;
                    return (
                      <li key={row.id}>
                        <div className="flex items-center gap-2">
                          <textarea
                            rows={2}
                            onKeyDown={(event) => event.key === "Enter" && event.preventDefault()} // One instruction is one line.
                            aria-label={`Guidance ${i + 1}`} aria-invalid={!!error} aria-describedby={error && `${id}-guidance-${i}`} className={cn(CONTROL, "resize-none py-1.5", error && "border-danger")} {...register(`guidance.${i}.text`)} />
                          <button
                            type="button"
                            aria-label={`Remove guidance ${i + 1}`}
                            onClick={() => {
                              guidance.remove(i);
                              add.current?.focus();
                            }}
                            className="cursor-pointer rounded-md p-1.5 text-muted hover:text-fg disabled:cursor-not-allowed"
                          >
                            <X aria-hidden className="size-4" />
                          </button>
                        </div>
                        <FieldError id={`${id}-guidance-${i}`}>{error}</FieldError>
                      </li>
                    );
                  })}
                </ul>
                <FieldError id={`${id}-guidance-all`}>{errors.guidance?.root?.message ?? errors.guidance?.message}</FieldError>
              </div>
            </div>
          </Section>
        </fieldset>
        {canEdit && (
          <div className="sticky bottom-0 z-10 -mx-10 mt-5 -mb-6 border-t border-border bg-surface px-10 py-3.5">
            {saveError && (
              <div className="mb-3">
                <ErrorBanner>{saveError}</ErrorBanner>
              </div>
            )}
            <div className="flex items-center gap-3">
              <p role="status" className="mr-auto text-sm text-muted">
                {isDirty ? `Unsaved changes for ${client.name}` : "No unsaved changes"}
              </p>
              <Button variant="secondary" aria-disabled={!canSave} onClick={() => canSave && discard()}>
                Discard
              </Button>
              <Button type="submit" aria-disabled={!canSave}>
                Save settings
              </Button>
            </div>
          </div>
        )}
      </form>
    </>
  );
}

export const AgentSettingsScreen = () => <SettingsPage path="/agent-settings">{(props) => <AgentForm {...props} />}</SettingsPage>;
