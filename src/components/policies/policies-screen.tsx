"use client";

import Link from "next/link";
import { useRef } from "react";
import { useWatch } from "react-hook-form";
import { otherBlocked, pickRules, rulesSchema, rulesToForm, type RuleLimit, type Rules, type RulesInput } from "@/lib/policy-form";
import { cn } from "@/lib/cn";
import { StopAgent } from "../clients/stop-agent";
import { Button } from "../ui/button";
import { ErrorBanner } from "../ui/error-banner";
import { NotEnforced, RuleField, RuleSelect } from "../ui/rule-field";
import { Pill } from "../ui/status-chip";
import { BlockedTools } from "./blocked-tools";
import { PolicyPreview } from "./policy-preview";
import { ReadOnlyNote, Section, SettingsHeader, SettingsPage, type SettingsProps } from "./settings-page";
import { usePolicyForm, type FormPart } from "./use-policy-form";

const RULES: FormPart<RulesInput, Rules> = { schema: rulesSchema, pick: pickRules, toForm: rulesToForm, noun: "Policy" };

function StopCard({ client }: Pick<SettingsProps, "client">) {
  const card = useRef<HTMLElement>(null);
  const stopped = client.stopped_at !== null;
  return (
    <section ref={card} tabIndex={-1} aria-label="Danger zone" className="rounded-xl border border-danger bg-danger/15 px-4.5 py-4">
      <p className="text-sm font-medium text-danger-text">Danger zone</p>
      <h2 className="mt-1.5 text-base font-semibold">{stopped ? `Agent stopped for ${client.name}` : `Stop agent for ${client.name}`}</h2>
      <p className="mt-1.5 mb-3.5 text-sm text-muted">{stopped ? "No new actions until an admin resumes it." : "Halts active runs and blocks all new actions until an admin resumes it."}</p>
      {stopped && (
        <Link href={`/clients/${encodeURIComponent(client.id)}`} className="rounded-md text-sm font-medium text-primary hover:underline">
          Go to resume
        </Link>
      )}
      <StopAgent client={client} focusAfter={card} />
    </section>
  );
}

function PoliciesForm({ policy, client, canEdit, timezone }: SettingsProps) {
  const { form, submit, canSave, saveError } = usePolicyForm(RULES, policy, client);
  const { register, control, setValue, formState } = form;
  const { errors, isDirty } = formState;
  const values = useWatch({ control }) as RulesInput;
  const parsed = rulesSchema.safeParse(values);
  const others = otherBlocked(policy.settings);
  const draft = parsed.success ? { ...policy.settings, ...parsed.data, blocked_tools: [...others, ...parsed.data.blocked_tools] } : null;
  const field = (name: RuleLimit) => ({ ...register(name), error: errors[name]?.message });

  return (
    <>
      <SettingsHeader path="/policies" client={client} subtitle={`Guardrails and limits for ${client.name}.`}>
        {canEdit && (
          <Button type="submit" form="policy-form" aria-disabled={!canSave} aria-describedby="policy-state">
            Save policy
          </Button>
        )}
      </SettingsHeader>
      {!canEdit && <ReadOnlyNote />}
      {saveError && (
        <div className="mb-4">
          <ErrorBanner>{saveError}</ErrorBanner>
        </div>
      )}
      <p id="policy-state" role="status" className="sr-only">
        {canEdit && (isDirty ? "Unsaved changes" : "No unsaved changes")}
      </p>
      <div className={cn("grid items-start gap-5", canEdit && "lg:grid-cols-[1.8fr_1fr]")}>
        <form id="policy-form" noValidate onSubmit={submit}>
          <fieldset disabled={!canEdit} className="min-w-0 space-y-3.5">
            <legend className="sr-only">Rules for {client.name}</legend>
            <Section title="Refunds" aside={<Pill tone="amber">Approval gate</Pill>}>
              <div className="space-y-3">
                <RuleField money label="Require human approval for any refund above" after="USD." {...field("refund_approval_threshold_cents")} />
                <RuleField money label="Block automatic refunds if the daily total exceeds" after="USD." note={<NotEnforced />} {...field("daily_refund_cap_cents")} />
              </div>
            </Section>
            <Section title="Messages">
              <div className="space-y-3">
                <RuleField label="Limit agent replies to" after="messages per day." note={<NotEnforced />} {...field("max_replies_per_day")} />
                <RuleSelect
                  label="Require approval before sending"
                  note={
                    <>
                      Auto: follows this. Auto with approval: every reply waits. Suggest only: a person sends.
                      {values.reply_approval === "low_confidence" && (
                        <span className="mt-1 block">
                          <NotEnforced>Low confidence is not enforced yet. To hold replies for review in Auto, choose every reply.</NotEnforced>
                        </span>
                      )}
                    </>
                  }
                  error={errors.reply_approval?.message}
                  {...register("reply_approval")}
                >
                  <option value="always">every reply</option>
                  <option value="low_confidence">low-confidence replies</option>
                  <option value="never">no replies</option>
                </RuleSelect>
              </div>
            </Section>
            <Section title="Spend">
              <div className="space-y-3">
                <RuleField money label="Refuse new runs once the monthly budget reaches" after="USD." {...field("monthly_budget_cents")} />
                <RuleField money label="Stop a single run if its spend exceeds" after="USD." {...field("max_spend_per_run_cents")} />
              </div>
            </Section>
            <Section title="Loops and limits">
              <div className="space-y-3">
                <RuleField label="Stop a run if the same tool is called more than" after="times in a row." {...field("max_repeat_calls")} />
                <RuleField label="Cap total tool actions at" after="per run." {...field("max_actions_per_run")} />
              </div>
            </Section>
            <Section title="Blocked tools" aside={<Pill tone="red">Hard block</Pill>}>
              <BlockedTools
                blocked={values.blocked_tools}
                others={others}
                error={errors.blocked_tools?.message}
                onChange={(next) => setValue("blocked_tools", next, { shouldDirty: true, shouldValidate: true })}
              />
            </Section>
          </fieldset>
        </form>
        {canEdit && (
          <div className="space-y-3.5">
            <PolicyPreview clientId={client.id} draft={draft} saved={policy.settings} timezone={timezone} />
            <StopCard client={client} />
          </div>
        )}
      </div>
    </>
  );
}

export const PoliciesScreen = () => <SettingsPage path="/policies">{(props) => <PoliciesForm {...props} />}</SettingsPage>;
