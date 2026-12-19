import { useEffect, useRef, type ReactNode } from "react";
import { ArrowUp, LoaderCircle } from "lucide-react";

import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Textarea } from "../ui/Textarea";

import "./common.css";

interface CommandComposerProps {
  value: string;
  placeholder: string;
  status?: string;
  controls?: ReactNode;
  busy?: boolean;
  onChange: (value: string) => void;
  onClear?: () => void;
  onSubmit?: () => void;
}

export function CommandComposer({
  value,
  placeholder,
  status = "Engine ulanmagan",
  controls,
  busy = false,
  onChange,
  onSubmit,
}: CommandComposerProps) {
  const canSubmit = Boolean(onSubmit) && Boolean(value.trim()) && !busy;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
  }, [value]);

  return (
    <Card className="command-composer">
      <Textarea
        ref={textareaRef}
        className="command-input"
        value={value}
        placeholder={placeholder}
        aria-label="Topshiriq matni"
        rows={1}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && canSubmit) {
            event.preventDefault();
            onSubmit?.();
          }
        }}
      />
      <div className="command-footer">
        {controls}
        <span role="status">{status}</span>
        <small className="composer-shortcut">Enter — yuborish</small>
        <div className="command-actions">
          <Button disabled={!canSubmit} onClick={onSubmit} aria-label="Topshiriq yuborish">
            {busy ? <LoaderCircle size={20} className="is-spinning" /> : <ArrowUp size={20} />}
          </Button>
        </div>
      </div>
    </Card>
  );
}
