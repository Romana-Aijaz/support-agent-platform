import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

const styles = cva(
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:border-transparent disabled:bg-raised disabled:text-muted aria-disabled:cursor-not-allowed aria-disabled:opacity-60",
  {
    variants: {
      variant: {
        primary: "bg-primary-strong text-on-primary hover:bg-primary-strong-hover",
        secondary: "border border-border bg-canvas text-fg hover:bg-raised",
        danger: "bg-danger-strong text-on-danger hover:bg-danger-strong-hover",
        "danger-outline": "border border-danger text-danger-text hover:bg-danger/15",
      },
    },
    defaultVariants: { variant: "primary" },
  },
);

export function Button({ variant, className, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof styles>) {
  return <button type={type} className={cn(styles({ variant }), className)} {...props} />;
}
