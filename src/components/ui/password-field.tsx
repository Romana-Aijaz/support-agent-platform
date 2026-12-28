"use client";

import { Eye, EyeOff } from "lucide-react";
import { useRef, useState, type ComponentProps } from "react";
import { TextField } from "./text-field";

/** Hidden by default. Hidden again when focus leaves the field, the window loses focus, or the form is submitted. */
export function PasswordField({ disabled, ...props }: Omit<ComponentProps<typeof TextField>, "type" | "trailing">) {
  const [visible, setVisible] = useState(false);
  const group = useRef<HTMLDivElement>(null);
  const shown = visible && !disabled;
  const Icon = shown ? EyeOff : Eye;

  return (
    <div
      ref={group}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setVisible(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) setVisible(false);
      }}
    >
      <TextField
        {...props}
        readOnly={disabled}
        type={shown ? "text" : "password"}
        // A browser's cloud spell checker must never see a shown password.
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        trailing={
          <button
            type="button"
            aria-label={shown ? "Hide password" : "Show password"}
            className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted hover:text-fg"
            // Focus stays where it is, so a mouse click does not count as leaving the field.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setVisible(!shown);
              // Something inside must have focus, or there would be no blur to hide it again.
              if (!group.current?.contains(document.activeElement)) group.current?.querySelector("input")?.focus();
            }}
          >
            <Icon aria-hidden className="size-4.5" />
          </button>
        }
      />
    </div>
  );
}
