import type { HTMLAttributes } from "react";
import "./ui.css";

type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ children, className = "", ...props }: CardProps) {
  return <div className={`ui-card ${className}`} {...props}>{children}</div>;
}
