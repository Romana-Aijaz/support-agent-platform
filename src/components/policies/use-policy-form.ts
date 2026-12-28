"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path, type PathValue } from "react-hook-form";
import type { z } from "zod";
import { ApiFailure } from "@/api/client";
import { refreshAll, type Client } from "@/api/clients";
import { policyQuery, savePolicy, type Policy } from "@/api/policy";
import { mergeChanges, type PolicySettings } from "@/lib/policy-form";
import { useGiveUp } from "../clients/stop-agent";
import { useToast } from "../ui/toast";

const FAILED = "Could not save. Your changes are still here. Try again.";

/** How one page's part of the policy becomes a form. Define it outside the component, so it stays the same object. */
export interface FormPart<F extends FieldValues, P extends Partial<PolicySettings>> {
  schema: z.ZodType<P, F>;
  pick: (settings: PolicySettings) => P;
  toForm: (part: P) => F;
  /** Such as "Policy", for the toast. */
  noun: string;
}

/** A form over part of the policy. Whatever goes wrong when saving, the values stay as typed. */
export function usePolicyForm<F extends FieldValues, P extends Partial<PolicySettings>>(part: FormPart<F, P>, policy: Policy, { id, name }: Client) {
  const { schema, pick, toForm, noun } = part;
  const cache = useQueryClient();
  const toast = useToast();
  const giveUp = useGiveUp();
  const [saveError, setSaveError] = useState<string | null>(null);
  // onTouched: checked on the first blur, then on every change, so a corrected value loses its error at once.
  const form = useForm<F, unknown, P>({ resolver: zodResolver(schema), mode: "onTouched", defaultValues: toForm(pick(policy.settings)) as DefaultValues<F> });
  const { reset, handleSubmit, setError, setValue, getValues, formState } = form;
  const { isDirty, isSubmitting } = formState;
  /** What the form started from. It does not move while there are unsaved changes. */
  const base = useRef(pick(policy.settings));

  useEffect(() => {
    if (isDirty) return;
    base.current = pick(policy.settings);
    reset(toForm(base.current));
  }, [isDirty, policy.settings, pick, toForm, reset]);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isDirty]);

  const discard = () => {
    setSaveError(null);
    reset(toForm(base.current));
  };

  const send = async (mine: P) => {
    if (!mergeChanges(base.current, mine, policy.settings, pick)) {
      discard(); // Only written differently, such as "100.00" for "100".
      toast("warning", "Nothing had changed, so nothing was saved.");
      return;
    }
    const sent = structuredClone(getValues());
    try {
      const latest = await cache.fetchQuery({ ...policyQuery(id), staleTime: 0 });
      const saved = await savePolicy(id, mergeChanges(base.current, mine, latest.settings, pick) ?? latest.settings);
      cache.setQueryData(policyQuery(id).queryKey, saved);
      const typedSince = structuredClone(getValues());
      base.current = pick(saved.settings);
      reset(toForm(base.current));
      for (const key of Object.keys(typedSince) as Path<F>[]) {
        const value = typedSince[key] as PathValue<F, Path<F>>;
        if (JSON.stringify(value) !== JSON.stringify(sent[key])) setValue(key, value, { shouldDirty: true });
      }
      toast("success", `${noun} saved for ${name}.`);
      refreshAll(cache);
    } catch (error) {
      if (error instanceof ApiFailure && error.status === 422) return refuse(error, mine);
      try {
        giveUp(error);
      } catch {
        setSaveError(FAILED);
      }
    }
  };

  /** Puts each message on its field. One about a setting that is not on this page goes in the banner. */
  const refuse = ({ fields, message }: ApiFailure, mine: P) => {
    const nameOf = (field: string) => field.split(/[.[]/)[0]!;
    const here = fields.filter((f) => nameOf(f.field) in mine);
    here.forEach((f, i) => setError(nameOf(f.field) as Path<F>, { type: "server", message: f.message }, { shouldFocus: i === 0 }));
    const elsewhere = fields.filter((f) => !here.includes(f)).map((f) => `${nameOf(f.field).replace(/_cents$/, "").replaceAll("_", " ")}: ${f.message}`);
    if (elsewhere.length || !here.length) setSaveError(["Could not save. Your changes are still here.", ...(elsewhere.length ? elsewhere : [message])].join(" "));
  };

  return {
    form,
    saveError,
    discard,
    canSave: isDirty && !isSubmitting,
    submit: (event: FormEvent) => {
      event.preventDefault();
      if (!isDirty || isSubmitting) return;
      setSaveError(null);
      void handleSubmit(send)();
    },
  };
}
