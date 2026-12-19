import { forwardRef, type TextareaHTMLAttributes } from "react";
import "./ui.css";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ className = "", ...props }, ref) {
  return <textarea ref={ref} className={`ui-textarea ${className}`} {...props} />;
});
