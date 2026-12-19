import './growth.css';
import { NavLink } from 'react-router-dom';
import { TrendingUp, Radar } from 'lucide-react';

export function AnalyticsTabs() {
  return (
    <nav className="analytics-segmented" aria-label="Tahlil bo‘limlari">
      <NavLink to="/growth" end className={({ isActive }) => (isActive ? 'is-active' : '')}>
        <TrendingUp size={15} aria-hidden="true" />
        Samaradorlik
      </NavLink>
      <NavLink to="/intelligence" end className={({ isActive }) => (isActive ? 'is-active' : '')}>
        <Radar size={15} aria-hidden="true" />
        Bozor tahlili
      </NavLink>
    </nav>
  );
}
