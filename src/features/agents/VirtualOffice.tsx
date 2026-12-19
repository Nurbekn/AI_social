import { useEffect, useId, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  ChevronRight,
  Clock,
  Coffee,
  Cpu,
  Crown,
  ExternalLink,
  Orbit,
  Users,
  X,
} from 'lucide-react';
import { appConfig } from '../../app/config';
import { useActiveBrand } from '../../hooks/useActiveBrand';
import type { OfficeActivity } from '../../services/officeApi';
import { useAtlasDraftStore } from '../atlas/useAtlasDraftStore';
import { formatUzDashDateTime } from '../studio/studioFormat';
import {
  agentRoleAccent,
  agentStatusLabel,
  effectiveOperation,
  isTestGhostAgent,
} from './agentStatus';
import './virtual-office.css';

function isWorking(agent: OfficeActivity) {
  return agent.status === 'ACTIVE' && (agent.activeRequests ?? 0) > 0;
}

function isResting(agent: OfficeActivity) {
  const op = effectiveOperation(agent).toLowerCase();
  return (
    agent.status === 'ACTIVE' &&
    !isWorking(agent) &&
    !agent.assigned &&
    agent.open.length === 0 &&
    ['idle', 'completed', 'cancelled'].includes(op)
  );
}

function hashSeed(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) >>> 0;
  }
  return h;
}

function MonsteraPlant({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return (
    <g transform={`translate(${x}, ${y}) scale(${scale})`}>
      <ellipse cy="10" rx="17" ry="7" fill="#000" opacity=".35" />
      <circle r="11" fill="#3a281d" stroke="#5e3c23" strokeWidth="1.5" />
      <ellipse cx="-8" cy="-6" rx="9" ry="6" transform="rotate(-25 -8 -6)" fill="#059669" />
      <ellipse cx="8" cy="-5" rx="9" ry="6" transform="rotate(25 8 -5)" fill="#10b981" />
      <ellipse cx="-5" cy="5" rx="8" ry="5" transform="rotate(20 -5 5)" fill="#047857" />
      <ellipse cx="6" cy="5" rx="8" ry="5" transform="rotate(-20 6 5)" fill="#059669" />
      <ellipse cx="0" cy="-9" rx="6" ry="5" fill="#34d399" />
    </g>
  );
}

function TechDesk({
  x,
  y,
  working,
  accent,
  director = false,
  lampId,
}: {
  x: number;
  y: number;
  working: boolean;
  accent: string;
  director?: boolean;
  lampId: string;
}) {
  const w = director ? 206 : 186;
  const half = w / 2;
  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* Warm desk lamp radial glow */}
      <ellipse cx={-half + 24} cy="-8" rx="58" ry="34" fill={`url(#${lampId})`} opacity={working ? '.92' : '.48'} />
      {/* Subtle desk zone floor shadow */}
      <rect
        x={-half - 8}
        y="-40"
        width={w + 16}
        height="122"
        rx="14"
        fill="#0d121d"
        fillOpacity=".65"
        stroke={working ? '#06b6d4' : '#263046'}
        strokeOpacity={working ? '.6' : '.55'}
        strokeWidth={working ? '1.6' : '1'}
      />
      {/* Walnut wood desk base shadow / edge (#5E3C23) */}
      <rect
        x={-half}
        y="-19"
        width={w}
        height="54"
        rx="8"
        fill="#5E3C23"
      />
      {/* Real walnut wood tabletop (#8B5E3C) */}
      <rect
        x={-half}
        y="-23"
        width={w}
        height="50"
        rx="8"
        fill="#8B5E3C"
        stroke="#5E3C23"
        strokeWidth="1.5"
      />
      {/* Wood grain highlight */}
      <line x1={-half + 10} y1="-16" x2={half - 10} y2="-16" stroke="#a6754f" strokeOpacity=".5" strokeWidth="1.2" />
      <line x1={-half + 16} y1="22" x2={half - 16} y2="22" stroke="#6f472b" strokeOpacity=".55" strokeWidth="1" />
      {/* Dual monitors with glowing cyan/blue screens */}
      <g>
        <rect x="-56" y="-35" width="52" height="30" rx="4" fill="#0b0f19" stroke="#334155" strokeWidth="1.1" />
        <rect
          x="-53"
          y="-32"
          width="46"
          height="24"
          rx="2"
          className={working ? 'vo-monitor-active' : 'vo-monitor'}
          fill={working ? '#06b6d4' : '#1e293b'}
          fillOpacity={working ? '.48' : '.92'}
        />
        <rect x="4" y="-35" width="52" height="30" rx="4" fill="#0b0f19" stroke="#334155" strokeWidth="1.1" />
        <rect
          x="7"
          y="-32"
          width="46"
          height="24"
          rx="2"
          className={working ? 'vo-monitor-active' : 'vo-monitor'}
          fill={working ? '#38bdf8' : '#1e293b'}
          fillOpacity={working ? '.46' : '.92'}
        />
        {/* Screen glow spill onto walnut desk */}
        {working && (
          <ellipse cx="0" cy="-2" rx="54" ry="12" fill="#38bdf8" opacity=".18" />
        )}
        <g stroke={working ? '#e0f2fe' : '#475569'} strokeWidth="1.6" strokeLinecap="round" opacity={working ? '.92' : '.5'}>
          <path d="M-47 -25H-16" />
          <path d="M-47 -19H-26" />
          <path d="M-47 -13H-20" />
          <path d="M13 -25H44" />
          <path d="M13 -19H36" />
          <path d="M13 -13H48" />
        </g>
      </g>
      {/* Keyboard + mouse */}
      <rect x="-25" y="7" width="48" height="10" rx="3" fill="#111622" stroke="#334155" strokeWidth="0.9" />
      <rect x="29" y="7" width="10" height="12" rx="4" fill="#111622" stroke="#334155" strokeWidth="0.9" />
      {/* Desk lamp (left) */}
      <circle cx={-half + 18} cy="4" r="6.5" fill="#fbbf24" opacity=".92" />
      <circle cx={-half + 18} cy="4" r="3" fill="#fef3c7" />
      {/* Small desk succulent plant (right) */}
      <g transform={`translate(${half - 18}, 4)`}>
        <circle r="7" fill="#3a281d" stroke="#5e3c23" strokeWidth="1" />
        <circle cx="-2.5" cy="-2" r="3.5" fill="#10b981" />
        <circle cx="2.5" cy="-1.5" r="3.2" fill="#34d399" />
        <circle cx="0" cy="2" r="3" fill="#059669" />
      </g>
      {/* Black ergonomic swivel chair */}
      <ellipse cx="0" cy="54" rx="22" ry="14" fill="#090c14" opacity=".45" />
      <rect x="-21" y="37" width="42" height="29" rx="10" fill="#141925" stroke="#2f3a54" strokeWidth="1.2" />
      <rect x="-24" y="61" width="48" height="8" rx="4" fill="#0b0f18" stroke="#252f45" strokeWidth="1" />
      {/* Active task beacon on desk top-right */}
      {working && (
        <circle cx={half - 6} cy="-34" r="4" fill={accent} className="vo-monitor-active" />
      )}
    </g>
  );
}

const HAIR_COLORS = ['#1d1916', '#3d281d', '#5c3a24', '#2a2733', '#7a4b2a'] as const;
const SKIN_TONES = ['#f2c9a5', '#e7b68e', '#f5d5b8'] as const;

function Avatar({
  id = '',
  name,
  roleLabel = '',
  x,
  y,
  color,
  state,
  posture = 'desk',
  selected = false,
}: {
  id?: string;
  name: string;
  roleLabel?: string;
  x: number;
  y: number;
  color: string;
  state: string;
  posture?: 'desk' | 'coffee' | 'meeting' | 'corridor' | 'owner';
  selected?: boolean;
}) {
  const sprite = useRef<SVGGElement>(null);
  const previous = useRef({ x, y });
  const [walking, setWalking] = useState(false);

  useEffect(() => {
    const moved = Math.abs(previous.current.x - x) > 2 || Math.abs(previous.current.y - y) > 2;
    previous.current = { x, y };
    if (!moved || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setWalking(true);
    const timer = window.setTimeout(() => setWalking(false), 2550);
    return () => window.clearTimeout(timer);
  }, [x, y]);

  const seed = hashSeed(`${id}:${name}`);
  const hairColor = HAIR_COLORS[seed % HAIR_COLORS.length];
  const skinTone = SKIN_TONES[seed % SKIN_TONES.length];
  const hairVariant = seed % 3;
  const roleHaystack = `${name} ${roleLabel}`.toLowerCase();
  const hasHeadphones = /video|editor|creative|design|media|reel|studio/.test(roleHaystack);
  const hasGlasses = !hasHeadphones && /analyst|research|strateg|atlas|growth|tahlil|direktor/.test(roleHaystack);
  const isOwner = state === 'owner' || posture === 'owner';
  const isTyping = !walking && (posture === 'desk' || posture === 'owner') && state !== 'inactive';
  const hasCoffeeMug = !walking && posture === 'coffee';
  const shortName = name.length > 15 ? `${name.slice(0, 14)}…` : name;
  const pillW = Math.min(118, Math.max(68, shortName.length * 6.5 + 24));

  return (
    <g
      ref={sprite}
      className={`vo-character ${walking ? 'vo-character--walking' : ''} ${isTyping ? 'vo-character--typing' : ''} ${posture === 'coffee' ? 'vo-character--resting' : ''} ${selected ? 'is-selected' : ''}`}
      data-state={state}
      style={{ transform: `translate(${x}px, ${y}px)` }}
    >
      <g className="vo-character-body">
        {selected && (
          <circle cy="-8" r="31" fill="none" stroke={color} strokeWidth="2" strokeDasharray="4 3" opacity=".95" />
        )}
        {state === 'running' && (
          <circle cy="-36" r="5" fill="#34d399" className="vo-active-beacon" />
        )}
        {/* Ground shadow */}
        <ellipse cy="16" rx="17" ry="6.5" fill="#000" opacity=".38" />
        {/* Legs */}
        <rect className="vo-leg vo-leg--left" x="-9" y="5" width="7" height="12" rx="3.5" fill="#1e293b" />
        <rect className="vo-leg vo-leg--right" x="2" y="5" width="7" height="12" rx="3.5" fill="#1e293b" />
        {/* Torso / hoodie in department color */}
        <rect x="-15" y="-11" width="30" height="21" rx="8" fill={color} />
        {/* Collar / hoodie neckline */}
        <path d="M-6 -11 Q0 -5 6 -11" fill="none" stroke="#ffffff" strokeOpacity=".42" strokeWidth="2" strokeLinecap="round" />
        {/* Arms */}
        <rect className="vo-arm vo-arm--left" x="-19" y="-8" width="6" height="14" rx="3" fill={color} />
        <rect className="vo-arm vo-arm--right" x="13" y="-8" width="6" height="14" rx="3" fill={color} />
        {/* Hands */}
        <circle className="vo-arm vo-arm--left" cx="-16" cy="5" r="3" fill={skinTone} />
        <circle className="vo-arm vo-arm--right" cx="16" cy="5" r="3" fill={skinTone} />
        {/* Coffee mug in hand when in coffee lounge */}
        {hasCoffeeMug && (
          <g transform="translate(18, -1)">
            <rect x="-3" y="0" width="8" height="9" rx="2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.8" />
            <path d="M5 2.5 C7.5 2.5 7.5 6.5 5 6.5" fill="none" stroke="#cbd5e1" strokeWidth="1" />
            <path d="M0 -2 Q1 -5 0 -7" fill="none" stroke="#e2e8f0" strokeOpacity=".65" strokeWidth="1" strokeLinecap="round" />
          </g>
        )}
        {/* Head */}
        <circle cy="-22" r="12.5" fill={skinTone} />
        {/* Hair styles */}
        {hairVariant === 0 && (
          <path d="M-12.5 -23 C-12.5 -35 12.5 -35 12.5 -23 C9 -28 -9 -28 -12.5 -23 Z" fill={hairColor} />
        )}
        {hairVariant === 1 && (
          <path d="M-13 -21 C-13 -36 13 -36 13 -21 C10 -25 5 -28 -4 -27 C-9 -26 -11 -24 -13 -21 Z" fill={hairColor} />
        )}
        {hairVariant === 2 && (
          <path d="M-12.5 -22 C-13 -35 13 -35 12.5 -22 L12.5 -16 C10 -22 10 -26 0 -27 C-10 -26 -10 -22 -12.5 -16 Z" fill={hairColor} />
        )}
        {/* Eyes & warm slight smile */}
        <circle cx="-4.2" cy="-21.5" r="1.4" fill="#1e293b" />
        <circle cx="4.2" cy="-21.5" r="1.4" fill="#1e293b" />
        <path d="M-3.5 -16.8 Q0 -14.4 3.5 -16.8" fill="none" stroke="#7c4a32" strokeWidth="1.3" strokeLinecap="round" />
        {/* Role accessories */}
        {hasGlasses && (
          <g stroke="#0f172a" strokeWidth="1.2" fill="#38bdf8" fillOpacity=".15">
            <rect x="-8.5" y="-24.2" width="7" height="4.8" rx="1.5" />
            <rect x="1.5" y="-24.2" width="7" height="4.8" rx="1.5" />
            <line x1="-1.5" y1="-21.8" x2="1.5" y2="-21.8" />
          </g>
        )}
        {hasHeadphones && (
          <g>
            <path d="M-13 -22 A13 13 0 0 1 13 -22" fill="none" stroke="#06b6d4" strokeWidth="2.4" />
            <rect x="-15" y="-25" width="4" height="7" rx="2" fill="#06b6d4" />
            <rect x="11" y="-25" width="4" height="7" rx="2" fill="#06b6d4" />
          </g>
        )}
        {isOwner && (
          <path d="M-6 -35 L-4 -40 L0 -37 L4 -40 L6 -35 Z" fill="#fbbf24" stroke="#b45309" strokeWidth="0.7" />
        )}
      </g>
      {/* Clean non-overlapping name pill with status dot */}
      <rect
        x={-pillW / 2}
        y="21"
        width={pillW}
        height="19"
        rx="9.5"
        fill="#0d111b"
        fillOpacity=".92"
        stroke={selected ? color : '#28334d'}
        strokeWidth="1"
      />
      <circle className="vo-status" cx={-pillW / 2 + 10} cy="30.5" r="3.6" />
      <text x="4" y="34" textAnchor="middle" fontSize="9.8" fontWeight="600" fill="#e2e8f0">
        {shortName}
      </text>
    </g>
  );
}

export function VirtualOffice({
  agents,
  meetingIds = [],
  onOpenMeeting,
}: {
  agents: OfficeActivity[];
  meetingIds?: string[];
  onOpenMeeting?: () => void;
}) {
  const navigate = useNavigate();
  const { brandName } = useActiveBrand();
  const gridId = useId();
  const lampId = useId();
  const ovalGradId = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [roamingTick, setRoamingTick] = useState(0);
  const newConversation = useAtlasDraftStore((state) => state.newConversation);
  const appendPrompt = useAtlasDraftStore((state) => state.appendPrompt);

  const ordered = [...agents]
    .filter((agent) => !isTestGhostAgent(agent.name))
    .sort(
      (a, b) =>
        Number(b.catalogKey === 'atlas') - Number(a.catalogKey === 'atlas') ||
        a.name.localeCompare(b.name),
    );

  const attendees = ordered.filter(
    (agent) => agent.status === 'ACTIVE' && meetingIds.includes(agent.id),
  );
  const attending = new Set(attendees.map((agent) => agent.id));
  const idlePool = ordered.filter((agent) => isResting(agent) && !attending.has(agent.id));
  const working = ordered.filter(isWorking);

  // Autonomous subtle movement every 7s: most agents stay at their walnut desks,
  // only 1-2 idle agents visit the Coffee Lounge or stroll along the corridor at a time.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      setRoamingTick((t) => t + 1);
    }, 7000);
    return () => window.clearInterval(timer);
  }, []);

  const roamingAssignments = new Map<string, { zone: 'coffee' | 'corridor'; spotIndex: number }>();
  if (idlePool.length > 0) {
    const firstIdx = roamingTick % idlePool.length;
    roamingAssignments.set(idlePool[firstIdx].id, {
      zone: roamingTick % 3 === 1 ? 'corridor' : 'coffee',
      spotIndex: 0,
    });
    if (idlePool.length >= 3) {
      const secondIdx = (roamingTick + 2) % idlePool.length;
      if (secondIdx !== firstIdx) {
        roamingAssignments.set(idlePool[secondIdx].id, {
          zone: 'coffee',
          spotIndex: 1,
        });
      }
    }
  }
  const resting = idlePool.filter((agent) => roamingAssignments.get(agent.id)?.zone === 'coffee');

  const deskRows = Math.max(2, Math.ceil(Math.max(ordered.length, 1) / 3));
  const height = Math.max(650, 120 + deskRows * 165);
  const meetingY = 224;
  const meetingHeight = 198;
  const loungeY = meetingY + meetingHeight + 16;
  const loungeHeight = Math.max(196, height - loungeY - 18);

  function deskPosition(index: number) {
    return {
      x: 142 + (index % 3) * 242,
      y: 126 + Math.floor(index / 3) * 164,
    };
  }

  const selectedAgent = selectedId ? ordered.find((a) => a.id === selectedId) ?? null : null;
  const hoveredAgent = hoveredId ? ordered.find((a) => a.id === hoveredId) ?? null : null;

  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId]);

  function assignViaAtlas(agent: OfficeActivity) {
    newConversation();
    appendPrompt(`${agent.name} uchun yangi vazifa: `);
    setSelectedId(null);
    navigate('/');
  }

  return (
    <section className="virtual-office">
      <header className="vo-header">
        <div className="vo-title">
          <div className="vo-title-badge">
            <Building2 size={22} />
          </div>
          <div>
            <h2>{brandName} virtual ofisi</h2>
            <p>Jonli virtual ofis · {ordered.length} ta faol jamoa a’zosi</p>
          </div>
        </div>
        <button className="vo-meeting-btn" type="button" onClick={onOpenMeeting}>
          <Users size={15} aria-hidden="true" />
          Majlis chaqirish
        </button>
      </header>

      <div className="vo-counters">
        <span className="vo-counter vo-counter--cyan">
          <Users size={15} aria-hidden="true" />
          <strong>{ordered.length}</strong>
          <small>xodim</small>
        </span>
        <span className="vo-counter vo-counter--emerald">
          <Activity size={15} aria-hidden="true" />
          <strong>{working.length}</strong>
          <small>ishlamoqda</small>
        </span>
        <span className="vo-counter vo-counter--amber">
          <Coffee size={15} aria-hidden="true" />
          <strong>{resting.length}</strong>
          <small>dam olishda</small>
        </span>
        <span className="vo-counter vo-counter--violet">
          <Crown size={15} aria-hidden="true" />
          <strong>{attendees.length}</strong>
          <small>majlisda</small>
        </span>
      </div>

      {/* Modern Dark Architectural Floorplan */}
      <div className="vo-map-shell">
        {hoveredAgent && (
          <div className="vo-hover-tooltip" role="status">
            <strong>{hoveredAgent.name}</strong>
            <span>{agentRoleAccent(hoveredAgent).roleLabel}</span>
            <p>
              {hoveredAgent.assigned?.description ??
                hoveredAgent.recentRuns?.[0]?.task ??
                agentStatusLabel(effectiveOperation(hoveredAgent))}
            </p>
          </div>
        )}

        <div className="vo-map" tabIndex={0} aria-label="Virtual ofis xaritasi">
          <svg viewBox={`0 0 1200 ${height}`} aria-label="Virtual ofis xaritasi">
            <defs>
              <pattern id={gridId} width="32" height="32" patternUnits="userSpaceOnUse">
                <rect width="32" height="32" fill="#141925" />
                <path
                  d="M32 0H0V32"
                  fill="none"
                  stroke="#94a3b8"
                  strokeOpacity=".07"
                  strokeWidth="1"
                />
              </pattern>
              <radialGradient id={lampId} cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fbbf24" stopOpacity=".28" />
                <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
              </radialGradient>
              <linearGradient id={ovalGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#352a57" />
                <stop offset="50%" stopColor="#231c3d" />
                <stop offset="100%" stopColor="#1b1630" />
              </linearGradient>
            </defs>

            {/* Base Dark Architectural Floor */}
            <rect width="1200" height={height} rx="18" fill="#0d111a" />

            {/* ZONE 1: ISH ZONASI (Left — Dark Slate Tile Floor #141925) */}
            <rect
              x="18"
              y="18"
              width="750"
              height={height - 36}
              rx="14"
              fill={`url(#${gridId})`}
              className="vo-glass-wall vo-glass-wall--cyan"
            />
            <rect x="34" y="32" width="142" height="26" rx="8" fill="#182235" stroke="#38bdf8" strokeOpacity=".38" />
            <text x="48" y="49" className="vo-room-label vo-room-label--cyan">
              ISH ZONASI
            </text>
            <MonsteraPlant x={742} y={50} scale={0.95} />
            <MonsteraPlant x={44} y={height - 46} scale={0.92} />

            {/* Render ONLY real agent walnut desks */}
            {ordered.map((agent, index) => {
              const { x, y } = deskPosition(index);
              const accent = agentRoleAccent(agent);
              return (
                <TechDesk
                  key={agent.id}
                  x={x}
                  y={y}
                  working={isWorking(agent)}
                  accent={accent.color}
                  director={agent.catalogKey === 'atlas'}
                  lampId={lampId}
                />
              );
            })}

            {/* ZONE 2: RAHBAR XONASI (Top Right — Warm Amber-Brown Floor #231C15) */}
            <rect
              x="786"
              y="18"
              width="396"
              height="190"
              rx="14"
              fill="#231C15"
              stroke="#D97706"
              strokeOpacity=".35"
              strokeWidth="1.8"
            />
            {/* Soft executive rug */}
            <rect x="854" y="52" width="260" height="136" rx="14" fill="#2e2319" stroke="#D97706" strokeOpacity=".22" strokeWidth="1" />
            <rect x="802" y="30" width="156" height="24" rx="8" fill="#322518" stroke="#D97706" strokeOpacity=".45" />
            <text x="815" y="46" className="vo-room-label vo-ceo-label">
              RAHBAR XONASI
            </text>
            {/* Large mahogany executive desk + laptop + 2 guest chairs */}
            <g transform="translate(984, 106)">
              <rect x="-86" y="-22" width="172" height="46" rx="8" fill="#472114" />
              <rect x="-86" y="-26" width="172" height="44" rx="8" fill="#6b3522" stroke="#472114" strokeWidth="1.4" />
              <line x1="-74" y1="-19" x2="74" y2="-19" stroke="#8c4a32" strokeOpacity=".5" strokeWidth="1.2" />
              {/* Silver laptop */}
              <rect x="-24" y="-14" width="48" height="26" rx="4" fill="#94a3b8" stroke="#334155" strokeWidth="1" />
              <rect x="-21" y="-11" width="42" height="19" rx="2" fill="#0f172a" />
              <line x1="-14" y1="-4" x2="12" y2="-4" stroke="#38bdf8" strokeWidth="1.4" strokeLinecap="round" />
              <line x1="-14" y1="2" x2="6" y2="2" stroke="#fbbf24" strokeWidth="1.4" strokeLinecap="round" />
              {/* 2 Guest chairs in front of executive desk */}
              <rect x="-66" y="-44" width="32" height="15" rx="6" fill="#2a1f18" stroke="#d97706" strokeOpacity=".35" />
              <rect x="34" y="-44" width="32" height="15" rx="6" fill="#2a1f18" stroke="#d97706" strokeOpacity=".35" />
              {/* Executive leather chair */}
              <rect x="-22" y="26" width="44" height="24" rx="10" fill="#1c1512" stroke="#d97706" strokeOpacity=".4" />
            </g>
            <MonsteraPlant x={818} y={176} scale={0.95} />
            <MonsteraPlant x={1152} y={176} scale={0.95} />

            {/* ZONE 3: MAJLIS XONASI (Middle Right — Soft Violet Floor #1B162B) */}
            <g
              className="vo-clickable-zone"
              onClick={onOpenMeeting}
              role="button"
              tabIndex={0}
              aria-label="Majlis xonasini ochish"
            >
              <rect
                x="786"
                y={meetingY}
                width="396"
                height={meetingHeight}
                rx="14"
                fill="#1B162B"
                stroke="#8B5CF6"
                strokeOpacity={attendees.length > 0 ? '.85' : '.40'}
                strokeWidth={attendees.length > 0 ? '2.4' : '1.8'}
              />
              <rect x="802" y={meetingY + 12} width="152" height="24" rx="8" fill="#261d40" stroke="#8B5CF6" strokeOpacity=".45" />
              <text x="815" y={meetingY + 28} className="vo-room-label vo-room-label--violet">
                MAJLIS XONASI
              </text>
              {/* Presentation screen on right wall */}
              <g transform={`translate(1156, ${meetingY + 52})`}>
                <rect x="0" y="0" width="12" height="94" rx="4" fill="#0f172a" stroke="#8b5cf6" strokeOpacity=".65" strokeWidth="1.4" />
                <rect x="2" y="8" width="6" height="78" rx="2" fill="#38bdf8" fillOpacity={attendees.length > 0 ? '.75' : '.35'} />
              </g>
              {/* Modern oval conference table with glossy highlight */}
              <rect
                x="874"
                y={meetingY + 62}
                width="210"
                height="92"
                rx="46"
                fill={`url(#${ovalGradId})`}
                stroke={attendees.length > 0 ? '#a78bfa' : '#5b4b8a'}
                strokeWidth="2"
              />
              <ellipse cx="979" cy={meetingY + 86} rx="72" ry="12" fill="#ffffff" opacity=".06" />
              <rect
                x="930"
                y={meetingY + 102}
                width="98"
                height="10"
                rx="5"
                fill={attendees.length > 0 ? '#a78bfa' : '#3d3363'}
                opacity={attendees.length > 0 ? '.8' : '.6'}
              />
              {/* 6 Conference chairs around oval table */}
              {[918, 979, 1040].map((cx) => (
                <g key={cx}>
                  <rect
                    x={cx - 14}
                    y={meetingY + 42}
                    width="28"
                    height="15"
                    rx="7"
                    fill={attendees.length > 0 ? '#8b5cf6' : '#261f3d'}
                    fillOpacity={attendees.length > 0 ? '.42' : '1'}
                    stroke={attendees.length > 0 ? '#c4b5fd' : '#4c3e75'}
                    strokeWidth="1.2"
                  />
                  <rect
                    x={cx - 14}
                    y={meetingY + 160}
                    width="28"
                    height="15"
                    rx="7"
                    fill={attendees.length > 0 ? '#8b5cf6' : '#261f3d'}
                    fillOpacity={attendees.length > 0 ? '.42' : '1'}
                    stroke={attendees.length > 0 ? '#c4b5fd' : '#4c3e75'}
                    strokeWidth="1.2"
                  />
                </g>
              ))}
            </g>

            {/* ZONE 4: KOFE & DAM OLISH ZONASI (Bottom Right — Teal Floor #122426) */}
            <rect
              x="786"
              y={loungeY}
              width="396"
              height={loungeHeight}
              rx="14"
              fill="#122426"
              stroke="#14B8A6"
              strokeOpacity=".35"
              strokeWidth="1.8"
            />
            <rect x="802" y={loungeY + 12} width="212" height="24" rx="8" fill="#173033" stroke="#14B8A6" strokeOpacity=".42" />
            <text x="815" y={loungeY + 28} className="vo-room-label vo-room-label--emerald">
              KOFE &amp; DAM OLISH ZONASI
            </text>
            {/* Coffee bar counter + espresso machine */}
            <rect x="806" y={loungeY + 50} width="128" height="34" rx="8" fill="#5e3c23" stroke="#8b5e3c" strokeWidth="1.4" />
            <rect x="818" y={loungeY + 56} width="32" height="20" rx="4" fill="#0f172a" stroke="#14b8a6" strokeOpacity=".6" />
            <circle cx="830" cy={loungeY + 66} r="3" fill="#fbbf24" />
            <circle cx="841" cy={loungeY + 66} r="2.2" fill="#2dd4bf" />
            <circle cx="872" cy={loungeY + 67} r="5" fill="#f8fafc" opacity=".88" />
            <circle cx="894" cy={loungeY + 67} r="5" fill="#f8fafc" opacity=".88" />
            {/* L-shaped plush sofa */}
            <path
              d={`M964 ${loungeY + 52} H1148 A14 14 0 0 1 1162 ${loungeY + 66} V${loungeY + 146} A12 12 0 0 1 1150 ${loungeY + 158} H1116 A12 12 0 0 1 1104 ${loungeY + 146} V${loungeY + 96} H964 A12 12 0 0 1 952 ${loungeY + 84} V${loungeY + 64} A12 12 0 0 1 964 ${loungeY + 52} Z`}
              fill="#1b3538"
              stroke="#2dd4bf"
              strokeOpacity=".32"
              strokeWidth="1.4"
            />
            {/* Small round walnut coffee table */}
            <circle cx="1032" cy={loungeY + 132} r="26" fill="#5E3C23" />
            <circle cx="1032" cy={loungeY + 129} r="24" fill="#8B5E3C" stroke="#5E3C23" strokeWidth="1.2" />
            <circle cx="1025" cy={loungeY + 125} r="4" fill="#f8fafc" opacity=".85" />
            <circle cx="1040" cy={loungeY + 134} r="4" fill="#e2e8f0" opacity=".8" />
            <MonsteraPlant x={820} y={loungeY + loungeHeight - 30} scale={0.9} />
            <MonsteraPlant x={1152} y={loungeY + loungeHeight - 28} scale={0.85} />

            {/* Workspace Owner Avatar */}
            <Avatar
              id="workspace-owner"
              name={brandName || appConfig.workspace.ownerName}
              roleLabel="Owner"
              x={984}
              y={attendees.length ? meetingY + 108 : 154}
              color="#d97706"
              state="owner"
              posture={attendees.length ? 'meeting' : 'owner'}
            />

            {/* Real Agent Avatars (Clickable + Hover Tooltip + Live Autonomous Movement) */}
            {ordered.map((agent, index) => {
              const meetingIndex = attendees.findIndex((item) => item.id === agent.id);
              const roam = meetingIndex < 0 && !isWorking(agent) ? roamingAssignments.get(agent.id) : undefined;
              const desk = deskPosition(index);
              let x = desk.x;
              let y = desk.y + 52;
              let posture: 'desk' | 'coffee' | 'meeting' | 'corridor' = 'desk';
              if (meetingIndex >= 0) {
                x = 918 + (meetingIndex % 3) * 61;
                y = meetingIndex < 3 ? meetingY + 76 : meetingY + 144;
                posture = 'meeting';
              } else if (roam?.zone === 'coffee') {
                const loungeSpots = [
                  { x: 998, y: loungeY + 86 },
                  { x: 882, y: loungeY + 126 },
                ];
                const spot = loungeSpots[roam.spotIndex % loungeSpots.length];
                x = spot.x;
                y = spot.y;
                posture = 'coffee';
              } else if (roam?.zone === 'corridor') {
                x = 758;
                y = loungeY + 34;
                posture = 'corridor';
              }
              const op = effectiveOperation(agent);
              const state =
                agent.status === 'INACTIVE'
                  ? 'inactive'
                  : isWorking(agent)
                    ? 'running'
                    : meetingIndex >= 0
                      ? 'meeting'
                      : roam
                        ? 'idle'
                        : ['running', 'reviewing'].includes(op)
                          ? 'queued'
                          : op;
              const accent = agentRoleAccent(agent);
              return (
                <g
                  key={agent.id}
                  className="vo-agent-hit"
                  role="button"
                  tabIndex={0}
                  aria-label={`${agent.name} tafsilotlarini ochish`}
                  onClick={() => setSelectedId(agent.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedId(agent.id);
                    }
                  }}
                  onMouseEnter={() => setHoveredId(agent.id)}
                  onMouseLeave={() => setHoveredId((prev) => (prev === agent.id ? null : prev))}
                >
                  <Avatar
                    id={agent.id}
                    name={agent.name}
                    roleLabel={accent.roleLabel}
                    x={x}
                    y={y}
                    color={accent.color}
                    state={state}
                    posture={posture}
                    selected={selectedId === agent.id}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Role-Coded Dark Roster Cards */}
      {ordered.length ? (
        <ul className="vo-roster" aria-label="Agentlarning joriy holati">
          {[...ordered]
            .sort((left, right) => Number(isWorking(right)) - Number(isWorking(left)))
            .map((agent) => {
              const running = isWorking(agent);
              const op = effectiveOperation(agent);
              const accent = agentRoleAccent(agent);
              const latest = agent.recentRuns?.find((run) => run.model);
              const active = agent.recentRuns?.find((run) => run.status === 'RUNNING');
              const status = running
                ? agentStatusLabel(op)
                : ['running', 'reviewing'].includes(op)
                  ? 'Serverda bajarilmoqda'
                  : agentStatusLabel(op);
              return (
                <li
                  key={agent.id}
                  className={`vo-roster-card vo-roster-card--${accent.tone} ${selectedId === agent.id ? 'is-selected' : ''}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedId(agent.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelectedId(agent.id);
                    }
                  }}
                >
                  <div className="vo-roster-top">
                    <span className={`vo-role-tag vo-role-tag--${accent.tone}`}>
                      {accent.roleLabel}
                    </span>
                    <small className="vo-roster-status" data-state={running ? 'running' : op}>
                      {status}
                    </small>
                  </div>
                  <div className="vo-roster-name">
                    <strong>{agent.name}</strong>
                    <ChevronRight size={15} aria-hidden="true" />
                  </div>
                  <p>
                    {agent.assigned?.description ??
                      active?.task ??
                      (running ? 'AI so‘rovi bajarilmoqda' : 'Biriktirilgan vazifa yo‘q')}
                  </p>
                  <small className="vo-roster-model">
                    <Cpu size={12} aria-hidden="true" />
                    {running
                      ? active?.model ?? 'Faol model'
                      : latest?.model ?? 'Model hali ishlatilmagan'}
                  </small>
                </li>
              );
            })}
        </ul>
      ) : (
        <p className="vo-empty-note">Jamoaga hali agent qo‘shilmagan.</p>
      )}

      {/* Slide-Over Agent Inspector Drawer */}
      {selectedAgent && (() => {
        const accent = agentRoleAccent(selectedAgent);
        const running = isWorking(selectedAgent);
        const op = effectiveOperation(selectedAgent);
        const latestModel =
          selectedAgent.recentRuns?.find((run) => run.model)?.model ?? 'Aniqlanmagan';
        return (
          <div
            className="vo-inspector-backdrop"
            role="presentation"
            onClick={() => setSelectedId(null)}
          >
            <aside
              className={`vo-inspector vo-inspector--${accent.tone}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="vo-inspector-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="vo-inspector-head">
                <div className="vo-inspector-id">
                  <span className={`vo-role-tag vo-role-tag--${accent.tone}`}>
                    {accent.roleLabel}
                  </span>
                  <h3 id="vo-inspector-title">{selectedAgent.name}</h3>
                </div>
                <button
                  type="button"
                  className="vo-inspector-close"
                  aria-label="Yopish"
                  onClick={() => setSelectedId(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="vo-inspector-stats">
                <div>
                  <small>Holat</small>
                  <strong className="vo-roster-status" data-state={running ? 'running' : op}>
                    {agentStatusLabel(op)}
                  </strong>
                </div>
                <div>
                  <small>Model</small>
                  <strong>{latestModel}</strong>
                </div>
                <div>
                  <small>30 kunlik ijro</small>
                  <strong>{selectedAgent.metrics?.completed ?? 0} ta</strong>
                </div>
              </div>

              <div className="vo-inspector-section">
                <h4>Joriy / oxirgi vazifa</h4>
                <p>
                  {selectedAgent.assigned?.description ??
                    selectedAgent.recentRuns?.[0]?.task ??
                    'Hozircha faol vazifa biriktirilmagan.'}
                </p>
              </div>

              {selectedAgent.recentRuns && selectedAgent.recentRuns.length > 0 && (
                <div className="vo-inspector-section">
                  <h4>So‘nggi faoliyat</h4>
                  <ul className="vo-inspector-runs">
                    {selectedAgent.recentRuns.slice(0, 5).map((run) => (
                      <li key={run.id}>
                        <span>{run.task}</span>
                        <small>
                          <Clock size={11} aria-hidden="true" />
                          {formatUzDashDateTime(run.completedAt ?? run.createdAt, 'Asia/Tashkent')}
                          {run.model ? ` · ${run.model}` : ''}
                        </small>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="vo-inspector-actions">
                <button
                  type="button"
                  className="vo-assign-btn"
                  onClick={() => assignViaAtlas(selectedAgent)}
                >
                  <Orbit size={15} aria-hidden="true" />
                  Atlas orqali vazifa berish
                </button>
                <Link
                  to={`/agents/${selectedAgent.id}`}
                  className="vo-profile-link"
                  onClick={() => setSelectedId(null)}
                >
                  To‘liq profil
                  <ExternalLink size={13} aria-hidden="true" />
                </Link>
              </div>
            </aside>
          </div>
        );
      })()}
    </section>
  );
}
