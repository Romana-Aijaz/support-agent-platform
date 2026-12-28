import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { isLooser } from "@/components/ui/mode-chip";
import { formatDayRange } from "@/lib/format";
import { agentSchema, agentToForm, mergeChanges, pickAgent, pickRules, rulesSchema, rulesToForm, type RulesInput } from "@/lib/policy-form";
import { dollarsToCents, GUIDANCE_LENGTH, GUIDANCE_MAX, LIMITS, limitText, readLimit, TONE_MAX, type LimitField } from "@/lib/policy-limits";
import { DEFAULT_POLICY, fixtures } from "../src/mocks/fixtures";
import { policy } from "../src/mocks/validate";
import { contractText } from "./contract";

const contract = parse(contractText).components.schemas.PolicyInput.properties;
const rules = rulesToForm(pickRules(DEFAULT_POLICY));
const problem = (patch: Partial<RulesInput>) => {
  const result = rulesSchema.safeParse({ ...rules, ...patch });
  return result.success ? null : result.error.issues.map((i) => i.message).join(" ");
};

describe("limits", () => {
  it("are the ones in openapi.yaml, for every number in the policy", () => {
    const numbers = Object.entries<{ type: string; minimum: number; maximum: number }>(contract).filter(([, p]) => p.type === "integer");
    expect(LIMITS).toEqual(Object.fromEntries(numbers.map(([name, p]) => [name, { min: p.minimum, max: p.maximum }])));
    expect([TONE_MAX, GUIDANCE_MAX, GUIDANCE_LENGTH]).toEqual([contract.tone.maxLength, contract.guidance.maxItems, contract.guidance.items.maxLength]);
  });

  it.each(Object.keys(LIMITS) as LimitField[])("%s accepts its limits, and the API refuses a value past them in the form's words", (field) => {
    const { min, max } = LIMITS[field];
    for (const value of [min, max]) expect(readLimit(field, limitText(field, value))).toEqual({ value });
    for (const value of [min - 1, max + 1]) {
      const typed = readLimit(field, limitText(field, value));
      let refused: unknown;
      try {
        policy({ ...DEFAULT_POLICY, [field]: value });
      } catch (e) {
        refused = e;
      }
      expect(refused).toMatchObject({ status: 422, fields: [{ field, message: (typed as { error: string }).error }] });
    }
  });
});

describe("dollars to cents", () => {
  it.each([["100", 10000], ["$100", 10000], ["5,000", 500000], ["1,250.5", 125050], ["19.99", 1999], ["1.10", 110], ["0", 0], ["-0", 0], [" 2.00 ", 200], ["1005.01", 100501], ["-5", -500]])("%s is %i", (text, cents) => {
    expect(dollarsToCents(text)).toBe(cents);
  });
  it.each(["", "abc", "1.234", "1,00", "1e3", "10 20", "1.", "Infinity", "0x10", "--5"])("%j is not an amount", (text) => {
    expect(dollarsToCents(text)).toBeNull();
  });
  it("comes back as it was typed", () => {
    for (const cents of [0, 1, 99, 10000, 9950, 500000]) expect(dollarsToCents(limitText("monthly_budget_cents", cents))).toBe(cents);
  });
});

describe("Policies & Rules validation", () => {
  it("accepts every saved policy, and changes nothing on the way through the form", () => {
    for (const { settings } of fixtures.policies) expect(rulesSchema.parse(rulesToForm(pickRules(settings)))).toEqual(pickRules(settings));
  });

  it.each([
    ["too high", { daily_refund_cap_cents: "25,000" }, "Value too high. Maximum allowed is $5,000."],
    ["one cent too high", { daily_refund_cap_cents: "5000.01" }, "Value too high. Maximum allowed is $5,000."],
    ["far too high", { monthly_budget_cents: "9".repeat(400) }, "Value too high. Maximum allowed is $100,000."],
    ["negative", { refund_approval_threshold_cents: "-1" }, "Value too low. Minimum allowed is $0."],
    ["empty", { monthly_budget_cents: "  " }, "Enter an amount."],
    ["not a number", { max_spend_per_run_cents: "two" }, "Enter an amount in dollars, such as 100 or 99.50."],
    ["count too high", { max_replies_per_day: "1001" }, "Value too high. Maximum allowed is 1,000."],
    ["count negative", { max_replies_per_day: "-1" }, "Value too low. Minimum allowed is 0."],
    ["count empty", { max_repeat_calls: "" }, "Enter a number."],
    ["count not whole", { max_actions_per_run: "1.5" }, "Enter a whole number."],
    ["count not a number", { max_actions_per_run: "many" }, "Enter a whole number."],
  ])("%s", (_, patch, message) => expect(problem(patch)).toBe(message));

  it("only takes the agent's own tools", () => {
    expect(problem({ blocked_tools: ["close_ticket"] })).toBeNull();
    expect(problem({ blocked_tools: ["send_vendor_email" as "close_ticket"] })).not.toBeNull();
  });
});

describe("Agent settings validation", () => {
  const agent = agentToForm(pickAgent(DEFAULT_POLICY));
  const messages = (patch: Partial<typeof agent>) => agentSchema.safeParse({ ...agent, ...patch }).error?.issues.map((i) => i.message);

  it("accepts the saved settings, and refuses empty or long text", () => {
    expect(agentSchema.parse(agent)).toEqual(pickAgent(DEFAULT_POLICY));
    expect(messages({ guidance: [{ text: " " }] })).toEqual(["Write the guidance or remove it."]);
    expect(messages({ guidance: [{ text: "x".repeat(201) }] })).toEqual(["Use 200 characters or fewer."]);
    expect(messages({ tone: "x".repeat(1001) })).toEqual(["Use 1000 characters or fewer."]);
  });
});

describe("merging changes into the newest policy", () => {
  const base = pickRules(DEFAULT_POLICY);

  it("changes only what this person edited", () => {
    const latest = { ...DEFAULT_POLICY, monthly_budget_cents: 99900, tone: "New tone" };
    expect(mergeChanges(base, { ...base, max_replies_per_day: 10 }, latest, pickRules)).toEqual({ ...latest, max_replies_per_day: 10 });
  });

  it("returns null when nothing changed", () => {
    expect(mergeChanges(base, { ...base }, DEFAULT_POLICY, pickRules)).toBeNull();
  });

  it("adds and removes single entries of a list, and keeps blocked names that are not agent tools", () => {
    const from = { ...base, blocked_tools: ["close_ticket" as const, "get_ticket" as const] };
    const latest = { ...DEFAULT_POLICY, blocked_tools: ["export_customer_pii", "close_ticket", "get_ticket", "draft_reply"] };
    const merged = mergeChanges(from, { ...from, blocked_tools: ["close_ticket", "issue_refund"] }, latest, pickRules)!;
    expect(merged.blocked_tools).toEqual(["export_customer_pii", "close_ticket", "draft_reply", "issue_refund"]);
  });

  it("keeps the order of edited guidance", () => {
    const agent = pickAgent({ ...DEFAULT_POLICY, guidance: ["a", "b", "c"] });
    const latest = { ...DEFAULT_POLICY, guidance: ["a", "b", "c"] };
    expect(mergeChanges(agent, { ...agent, guidance: ["a", "B", "c"] }, latest, pickAgent)!.guidance).toEqual(["a", "B", "c"]);
  });
});

it("knows a looser mode from a stricter one", () => {
  expect([isLooser("auto", "auto_with_approval"), isLooser("auto_with_approval", "suggest_only"), isLooser("auto", "suggest_only")]).toEqual([true, true, true]);
  expect([isLooser("suggest_only", "auto"), isLooser("auto_with_approval", "auto"), isLooser("auto", "auto")]).toEqual([false, false, false]);
});

it("shows a range of days without its exclusive end", () => {
  expect(formatDayRange("2026-12-21T05:00:00Z", "2026-12-28T05:00:00Z", "America/New_York")).toBe("Dec 21–27");
  expect(formatDayRange("2026-11-28T05:00:00Z", "2026-12-05T05:00:00Z", "America/New_York")).toBe("Nov 28–Dec 4");
});
