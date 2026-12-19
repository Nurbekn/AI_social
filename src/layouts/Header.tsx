import { Moon, PanelLeftClose, PanelLeftOpen, Sun } from "lucide-react";
import { useLocation } from "react-router-dom";

import { SearchDialog } from "../components/common/SearchDialog";
import { Button } from "../components/ui/Button";
import { useThemeStore } from "../stores/useThemeStore";
import { navigation } from "./navigation";

export function Header({ collapsed, onToggleSidebar }: { collapsed: boolean; onToggleSidebar: () => void }) {
  const location = useLocation();
  const theme = useThemeStore((state) => state.theme);
  const toggleTheme = useThemeStore((state) => state.toggleTheme);
  const currentPage = navigation
    .flatMap(group => group.items)
    .filter(item => item.path === location.pathname || (item.path !== '/' && location.pathname.startsWith(`${item.path}/`)))
    .sort((a, b) => b.path.length - a.path.length)[0];
  const pageTitle =
    location.pathname === '/telegram'
      ? 'Kanallar / Telegram'
      : location.pathname === '/instagram'
        ? 'Kanallar / Instagram'
        : location.pathname === '/intelligence'
          ? 'Tahlil'
          : location.pathname === '/automation'
            ? 'Avtomatlashtirish'
            : currentPage?.label ?? 'AI OS';

  return (
    <header className="desktop-header">
      <div className="header-left">
        <Button
          variant="ghost"
          className="header-icon-button"
          id="sidebar-toggle"
          onClick={onToggleSidebar}
          aria-label={collapsed ? "Menyuni ochish" : "Menyuni yig‘ish"}
          aria-expanded={!collapsed}
          aria-controls="main-sidebar"
          title={collapsed ? "Menyuni ochish" : "Menyuni yopish"}
        >
          {collapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
        </Button>
        <span className="header-divider" />
        <span className="header-page-title">{pageTitle}</span>
      </div>
      <div className="header-right">
        <SearchDialog />
        <Button
          variant="ghost"
          className="header-icon-button"
          onClick={toggleTheme}
          aria-label="Rang rejimini almashtirish"
          title="Rang rejimini almashtirish"
        >
          {theme === "dark" ? <Sun size={20} /> : <Moon size={20} />}
        </Button>
      </div>
    </header>
  );
}
