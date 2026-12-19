import { useLayoutEffect } from "react";
import type { PropsWithChildren } from "react";
import { useThemeStore } from "../stores/useThemeStore";

export function AppProviders({ children }: PropsWithChildren) {
  const theme = useThemeStore((state) => state.theme);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  return <>{children}</>;
}
