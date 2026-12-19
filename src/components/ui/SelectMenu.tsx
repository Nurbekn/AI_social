import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown, Check } from "lucide-react";
import "./select-menu.css";

export function SelectMenu<T extends string>({ label, value, options, onChange, icon }: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  icon?: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const selected = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (menu.current?.open && !event.composedPath().includes(menu.current)) menu.current.open = false;
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, []);

  function close(restoreFocus = false) {
    if (menu.current) menu.current.open = false;
    if (restoreFocus) trigger.current?.focus();
  }

  return (
    <details
      ref={menu}
      className="select-menu"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !menu.current?.open) return;
        event.preventDefault();
        close(true);
      }}
    >
      <summary ref={trigger} aria-label={`${label}: ${selected.label}`}>
        {icon}
        <span>{selected.label}</span>
        <ChevronDown size={14} />
      </summary>
      <div className="select-menu-options" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === selected.value}
            onClick={() => {
              onChange(option.value);
              close(true);
            }}
          >
            <span>{option.label}</span>
            {option.value === selected.value && <Check size={15} aria-hidden="true" />}
          </button>
        ))}
      </div>
    </details>
  );
}

