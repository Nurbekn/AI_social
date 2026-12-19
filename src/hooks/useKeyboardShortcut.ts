import { useEffect } from "react";

interface ShortcutOptions {
  key: string;
  modifier?: boolean;
}

export function useKeyboardShortcut(
  { key, modifier = false }: ShortcutOptions,
  callback: () => void,
) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const modifierPressed = event.ctrlKey || event.metaKey;
      const keyMatches = event.key.toLowerCase() === key.toLowerCase();
      if (!keyMatches || event.repeat || modifier !== modifierPressed) return;

      event.preventDefault();
      callback();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [key, modifier, callback]);
}
