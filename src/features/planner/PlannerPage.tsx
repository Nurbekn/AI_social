import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import { BrandIcon } from "../../components/ui/BrandIcon";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { officeApi } from "../../services/officeApi";
import { getPlannerTasks } from "../../services/plannerApi";
import { setupApi, type ChannelTimes, type SetupPlatform, type SetupStatus } from "../../services/setupApi";
import { apiRequest, useOwnerSession } from "../../services/apiClient";
import { useAtlasDraftStore } from "../atlas/useAtlasDraftStore";
import { taskStatusLabels, type PlannerTask } from "./planner.types";

import "./planner.css";

const TIMEZONE = "Asia/Tashkent";
const weekdays = ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"];
const UZ_MONTHS_LONG = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
] as const;

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const POPOVER_MINUTES = ["00", "10", "15", "20", "30", "40", "45", "50"] as const;
const QUICK_TIMES = ["09:00", "12:00", "14:00", "18:00", "20:00", "21:00"] as const;
const CLOCK_24_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

type PlannerTab = "all" | "telegram" | "instagram" | "system";

function splitClock(value: string): [string, string] {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return match ? [match[1], match[2]] : ["10", "00"];
}

function normalizeTypedClock(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length === 4) {
    const h = Number(digits.slice(0, 2));
    const m = Number(digits.slice(2, 4));
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${digits.slice(0, 2)}:${digits.slice(2, 4)}`;
    }
  }
  const colonMatch = /^(\d{1,2}):(\d{1,2})$/.exec(raw.trim());
  if (colonMatch) {
    const h = Number(colonMatch[1]);
    const m = Number(colonMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  return raw.trim();
}

function translateFailureReason(reason?: string): string | undefined {
  if (!reason) return undefined;
  const trimmed = reason.trim();
  if (!trimmed) return undefined;
  if (/daily publication limit reached/i.test(trimmed)) {
    return "Kunlik nashr limiti to‘lgan";
  }
  if (/emergency stop/i.test(trimmed)) {
    return "Favqulodda to‘xtatish (Emergency stop) faol";
  }
  if (/office is paused/i.test(trimmed)) {
    return "Ofis vaqtincha to‘xtatilgan";
  }
  if (/no eligible draft|no ready draft/i.test(trimmed)) {
    return "Nashr uchun tayyor qoralama topilmadi";
  }
  return trimmed;
}

function todayISO(timezone = TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function addDays(date: string, amount: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function getWeek(date: string) {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const monday = addDays(date, -weekday);
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

function formatUzLongDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return date;
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = UZ_MONTHS_LONG[monthIdx] ?? match[2];
  return `${day}-${monthName}, ${year}`;
}

function formatTime(date: string, timezone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: timezone,
  }).format(new Date(date));
}

function isSystemTask(task: PlannerTask): boolean {
  if (task.kind === "publication-slot" || task.kind === "instagram-daily-prep" || task.kind === "instagram-daily-fallback") {
    return false;
  }
  if (task.platform === "internal") return true;
  if (task.kind && ["opportunities", "reserve", "briefing", "research", "workflow-task"].includes(task.kind)) {
    return true;
  }
  if (/^(setup-discovery|setup-reserve:|source collection)/i.test(task.title.trim())) {
    return true;
  }
  return false;
}

interface PlannerResult {
  date: string;
  tasks: PlannerTask[];
  error?: string;
  timezone?: string;
  schedulerEnabled?: boolean;
}

export function PlannerPage() {
  const navigate = useNavigate();
  const authorized = useOwnerSession();
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [result, setResult] = useState<PlannerResult | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [cancelling, setCancelling] = useState("");
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<PlannerTab>("all");
  const [selectedTask, setSelectedTask] = useState<PlannerTask | null>(null);

  // Schedule editor state (PATCH /api/setup/schedules)
  const [editorOpen, setEditorOpen] = useState(false);
  const [setupInfo, setSetupInfo] = useState<SetupStatus | null>(null);
  const [todayTasks, setTodayTasks] = useState<PlannerTask[]>([]);
  const [igDailyOutcome, setIgDailyOutcome] = useState<string | null>(null);
  const [draftSchedules, setDraftSchedules] = useState<ChannelTimes[]>([]);
  const [savingSchedules, setSavingSchedules] = useState(false);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [openPickerKey, setOpenPickerKey] = useState<string | null>(null);
  const [editorStatus, setEditorStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const week = getWeek(selectedDate);
  const today = todayISO(result?.timezone ?? TIMEZONE);
  const newConversation = useAtlasDraftStore((state) => state.newConversation);
  const appendPrompt = useAtlasDraftStore((state) => state.appendPrompt);

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    getPlannerTasks(selectedDate, controller.signal)
      .then((planner) => {
        if (!controller.signal.aborted) {
          setResult({ date: selectedDate, ...planner });
          if (selectedDate === todayISO(planner.timezone ?? TIMEZONE)) {
            setTodayTasks(planner.tasks);
          }
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            date: selectedDate,
            tasks: [],
            error: error instanceof Error ? error.message : "Noma’lum xatolik",
          });
        }
      });
    return () => controller.abort();
  }, [authorized, selectedDate, refresh]);

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    const todayKey = todayISO(TIMEZONE);
    void getPlannerTasks(todayKey, controller.signal)
      .then((planner) => {
        if (!controller.signal.aborted) setTodayTasks(planner.tasks);
      })
      .catch(() => undefined);
    void apiRequest<{ outcome?: string } | null>("/api/video/reels/daily-status", "GET", 10_000, undefined, "json", controller.signal)
      .then((daily) => {
        if (!controller.signal.aborted) setIgDailyOutcome(daily?.outcome ?? null);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [authorized, refresh]);

  useEffect(() => {
    if (!selectedTask && !openPickerKey) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (openPickerKey) setOpenPickerKey(null);
        else setSelectedTask(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTask, openPickerKey]);

  async function openScheduleEditor(forceOpen = false) {
    if (editorOpen && !forceOpen) {
      setEditorOpen(false);
      setOpenPickerKey(null);
      return;
    }
    setEditorOpen(true);
    setLoadingSchedules(true);
    setNotice(null);
    setEditorStatus(null);
    setJustSaved(false);
    setOpenPickerKey(null);
    try {
      const status = await setupApi.status();
      setSetupInfo(status);
      const platforms: SetupPlatform[] = status.channels.length
        ? status.channels
        : ["telegram"];
      const normalized: ChannelTimes[] = platforms.map((p) => {
        const existing = status.schedules.find((s) => s.platform === p);
        return {
          platform: p,
          times: existing?.times.length
            ? [...existing.times]
            : p === "telegram" && status.publishTimes.length
              ? [...status.publishTimes]
              : [],
        };
      });
      setDraftSchedules(normalized);
    } catch {
      setNotice({ tone: "error", text: "Nashr vaqtlarini yuklab bo‘lmadi." });
      setEditorOpen(false);
    } finally {
      setLoadingSchedules(false);
    }
  }

  function updateSlotTime(platform: SetupPlatform, index: number, value: string) {
    setJustSaved(false);
    setEditorStatus(null);
    setDraftSchedules((prev) =>
      prev.map((group) =>
        group.platform === platform
          ? {
              ...group,
              times: group.times.map((t, i) => (i === index ? value : t)),
            }
          : group,
      ),
    );
  }

  function addSlotTime(platform: SetupPlatform, preset?: string) {
    setJustSaved(false);
    setEditorStatus(null);
    setDraftSchedules((prev) =>
      prev.map((group) => {
        if (group.platform !== platform || group.times.length >= 4) return group;
        if (preset) {
          if (group.times.includes(preset)) return group;
          return { ...group, times: [...group.times, preset].sort() };
        }
        const defaults = ["10:00", "14:00", "18:00", "20:00"];
        const candidate = defaults.find((t) => !group.times.includes(t)) ?? "12:00";
        return { ...group, times: [...group.times, candidate].sort() };
      }),
    );
  }

  function removeSlotTime(platform: SetupPlatform, index: number) {
    setJustSaved(false);
    setEditorStatus(null);
    setOpenPickerKey(null);
    setDraftSchedules((prev) =>
      prev.map((group) =>
        group.platform === platform
          ? { ...group, times: group.times.filter((_, i) => i !== index) }
          : group,
      ),
    );
  }

  async function saveSchedules() {
    if (!setupInfo) return;
    setOpenPickerKey(null);
    setEditorStatus(null);
    const normalizedGroups: ChannelTimes[] = draftSchedules.map((group) => ({
      platform: group.platform,
      times: group.times.map((t) => normalizeTypedClock(t)),
    }));
    for (const group of normalizedGroups) {
      const invalid = group.times.find((t) => !CLOCK_24_RE.test(t));
      if (invalid !== undefined) {
        setEditorStatus({
          tone: "error",
          text: `Noto‘g‘ri vaqt: «${invalid || "bo‘sh"}». 24 soatlik HH:MM (00:00–23:59) formatida kiriting.`,
        });
        return;
      }
    }
    const cleaned: ChannelTimes[] = normalizedGroups.map((group) => ({
      platform: group.platform,
      times: [...new Set(group.times)].sort(),
    }));
    setSavingSchedules(true);
    setNotice(null);
    try {
      const updated = await setupApi.schedules(cleaned, setupInfo.revision);
      setSetupInfo(updated);
      setDraftSchedules(
        cleaned.map((group) => {
          const fromServer = updated.schedules.find((s) => s.platform === group.platform);
          return {
            platform: group.platform,
            times: fromServer ? [...fromServer.times] : group.times,
          };
        }),
      );
      setJustSaved(true);
      setEditorStatus({ tone: "ok", text: "Vaqtlar saqlandi ✓" });
      setNotice({ tone: "ok", text: "Vaqtlar saqlandi ✓ — taqvim jadvali yangilandi." });
      setRefresh((value) => value + 1);
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Nashr vaqtlarini saqlab bo‘lmadi.";
      setJustSaved(false);
      setEditorStatus({ tone: "error", text: message });
    } finally {
      setSavingSchedules(false);
    }
  }

  async function cancelSchedule(id: string) {
    setCancelling(id);
    setNotice(null);
    try {
      await officeApi.cancelSchedule(id);
      setRefresh((value) => value + 1);
    } catch {
      setNotice({ tone: "error", text: "Vazifani bekor qilib bo‘lmadi." });
    } finally {
      setCancelling("");
    }
  }

  const currentResult = result?.date === selectedDate ? result : null;
  const allTasks = (currentResult?.tasks ?? []).slice().sort(
    (a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt),
  );
  const contentTasks = allTasks.filter((task) => !isSystemTask(task));
  const systemTasks = allTasks.filter(isSystemTask);
  const telegramCount = contentTasks.filter((t) => t.platform === "telegram").length;
  const instagramCount = contentTasks.filter((t) => t.platform === "instagram").length;

  const visibleTasks =
    activeTab === "system"
      ? systemTasks
      : activeTab === "telegram"
        ? contentTasks.filter((t) => t.platform === "telegram")
        : activeTab === "instagram"
          ? contentTasks.filter((t) => t.platform === "instagram")
          : contentTasks;

  const tz = currentResult?.timezone ?? TIMEZONE;

  function openAtlas() {
    newConversation();
    appendPrompt(
      `${selectedDate} sanasi uchun kontent rejasini ` +
        "tuzishga yordam ber. Hozircha avtomatik " +
        "nashrni yoqma.",
    );
    navigate("/");
  }

  return (
    <section className="planner-page">
      <header className="planner-header">
        <div>
          <h1>Taqvim</h1>
          <p>Kunlik Telegram va Instagram kontent nashr jadvali.</p>
        </div>
        <div className="planner-header-actions">
          {authorized && (
            <button
              type="button"
              className={`planner-edit-times-btn ${editorOpen ? "is-open" : ""}`}
              onClick={() => void openScheduleEditor()}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              Vaqtni o‘zgartirish
            </button>
          )}
          <Button onClick={openAtlas}>
            <Plus size={16} aria-hidden="true" />
            Atlas bilan rejalashtirish
          </Button>
        </div>
      </header>

      {/* Inline Editable Publish Times Panel (PATCH /api/setup/schedules) */}
      {editorOpen && (
        <Card className="planner-editor-card">
          <div className="planner-editor-head">
            <div>
              <h2>Nashr vaqtlarini sozlash</h2>
              <p>Har bir kanal uchun kunlik avtomatik nashr vaqtlarini tanlang ({tz}).</p>
            </div>
            <button
              type="button"
              className="planner-editor-close"
              aria-label="Yopish"
              onClick={() => setEditorOpen(false)}
            >
              <X size={16} />
            </button>
          </div>

          {loadingSchedules ? (
            <p className="planner-editor-loading" role="status">
              Jadval sozlamalari yuklanmoqda…
            </p>
          ) : (
            <>
              <div className="planner-editor-channels">
                {draftSchedules.map((group) => (
                  <div
                    key={group.platform}
                    className={`planner-editor-group planner-editor-group--${group.platform}`}
                  >
                    <div className="planner-editor-group-head">
                      <span className="planner-editor-brand">
                        <BrandIcon brand={group.platform} size={17} />
                        <strong>{group.platform === "telegram" ? "Telegram" : "Instagram"}</strong>
                      </span>
                      <button
                        type="button"
                        className="planner-add-slot-btn"
                        disabled={group.times.length >= 4 || savingSchedules}
                        onClick={() => addSlotTime(group.platform)}
                      >
                        <Plus size={13} aria-hidden="true" />
                        Vaqt qo‘shish
                      </button>
                    </div>
                    {group.times.length === 0 ? (
                      <p className="planner-editor-empty">
                        {group.platform === "instagram"
                          ? "Avtomatik kunlik Reel (10:00 / 20:00) rejimi faol. Maxsus vaqt qo‘shish ixtiyoriy."
                          : "Hozircha nashr vaqti belgilanmagan."}
                      </p>
                    ) : (
                      <div className="planner-time-chips">
                        {group.times.map((time, idx) => {
                          const chipKey = `${group.platform}-${idx}`;
                          const isPickerOpen = openPickerKey === chipKey;
                          const [hour, minute] = splitClock(time);
                          const isInvalid = !CLOCK_24_RE.test(time.trim());
                          return (
                            <div
                              key={chipKey}
                              className={`planner-time-chip-wrap ${isPickerOpen ? "is-open" : ""}`}
                            >
                              <div className={`planner-time-chip ${isInvalid ? "is-invalid" : ""}`}>
                                <button
                                  type="button"
                                  className="planner-time-clock-btn"
                                  aria-label="Soat tanlagichni ochish"
                                  aria-expanded={isPickerOpen}
                                  onClick={() =>
                                    setOpenPickerKey(isPickerOpen ? null : chipKey)
                                  }
                                >
                                  <Clock size={13} aria-hidden="true" />
                                </button>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  maxLength={5}
                                  className="planner-time-input"
                                  value={time}
                                  placeholder="HH:MM"
                                  aria-label={`${group.platform} nashr vaqti ${idx + 1}`}
                                  onFocus={() => setOpenPickerKey(chipKey)}
                                  onChange={(e) =>
                                    updateSlotTime(
                                      group.platform,
                                      idx,
                                      e.target.value.replace(/[^\d:]/g, "").slice(0, 5),
                                    )
                                  }
                                  onBlur={(e) =>
                                    updateSlotTime(
                                      group.platform,
                                      idx,
                                      normalizeTypedClock(e.target.value),
                                    )
                                  }
                                />
                                <button
                                  type="button"
                                  className="planner-remove-slot-btn"
                                  aria-label="Vaqtni o‘chirish"
                                  onClick={() => removeSlotTime(group.platform, idx)}
                                >
                                  <Trash2 size={13} aria-hidden="true" />
                                </button>
                              </div>

                              {isPickerOpen && (
                                <div
                                  className="planner-time-popover"
                                  role="dialog"
                                  aria-label="24 soatlik vaqt tanlagich"
                                >
                                  <div className="planner-popover-head">
                                    <span>Soat (00–23)</span>
                                    <button
                                      type="button"
                                      className="planner-popover-close"
                                      aria-label="Yopish"
                                      onClick={() => setOpenPickerKey(null)}
                                    >
                                      <X size={13} />
                                    </button>
                                  </div>
                                  <div className="planner-hour-grid">
                                    {HOURS_24.map((h) => (
                                      <button
                                        key={h}
                                        type="button"
                                        className={`planner-grid-cell ${h === hour ? "is-selected" : ""}`}
                                        onClick={() =>
                                          updateSlotTime(group.platform, idx, `${h}:${minute}`)
                                        }
                                      >
                                        {h}
                                      </button>
                                    ))}
                                  </div>
                                  <div className="planner-popover-label">Daqiqa</div>
                                  <div className="planner-minute-row">
                                    {POPOVER_MINUTES.map((m) => (
                                      <button
                                        key={m}
                                        type="button"
                                        className={`planner-grid-cell ${m === minute ? "is-selected" : ""}`}
                                        onClick={() => {
                                          updateSlotTime(group.platform, idx, `${hour}:${m}`);
                                          setOpenPickerKey(null);
                                        }}
                                      >
                                        :{m}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <div className="planner-quick-times" aria-label="Tez vaqt qo‘shish">
                      {QUICK_TIMES.map((qt) => {
                        const exists = group.times.includes(qt);
                        return (
                          <button
                            key={qt}
                            type="button"
                            className={`planner-quick-chip ${exists ? "is-added" : ""}`}
                            disabled={exists || group.times.length >= 4 || savingSchedules}
                            onClick={() => addSlotTime(group.platform, qt)}
                          >
                            +{qt}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {editorStatus && (
                <p
                  role={editorStatus.tone === "error" ? "alert" : "status"}
                  className={`planner-notice ${editorStatus.tone === "ok" ? "is-ok" : "is-error"}`}
                >
                  {editorStatus.text}
                </p>
              )}

              <div className="planner-editor-footer">
                <Button
                  variant="ghost"
                  disabled={savingSchedules}
                  onClick={() => {
                    setOpenPickerKey(null);
                    setEditorOpen(false);
                  }}
                >
                  {justSaved ? "Yopish" : "Bekor qilish"}
                </Button>
                <Button
                  disabled={savingSchedules}
                  onClick={() => void saveSchedules()}
                >
                  <Check size={15} aria-hidden="true" />
                  {savingSchedules
                    ? "Saqlanmoqda…"
                    : justSaved
                      ? "Saqlandi ✓"
                      : "Saqlash"}
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      {/* Bugungi avtomatik jadval */}
      {(() => {
        const tz = result?.timezone ?? TIMEZONE;
        const telegramSlots = todayTasks
          .filter((t) => t.kind === "publication-slot" && t.platform === "telegram")
          .sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt));
        const igSlotStatus: "ok" | "error" | "pending" =
          igDailyOutcome === "REEL_PUBLISHED" || igDailyOutcome === "AUTO_POST_PUBLISHED"
            ? "ok"
            : igDailyOutcome === "SKIPPED"
              ? "error"
              : "pending";
        return (
          <Card className="planner-today-auto" aria-label="Bugungi avtomatik jadval">
            <div className="planner-today-auto-head">
              <strong>⚡ Bugungi avtomatik jadval</strong>
              <small>{formatUzLongDate(today)} · {tz}</small>
            </div>
            <div className="planner-today-auto-chips">
              <span className={`planner-auto-slot is-${igSlotStatus}`}>
                <BrandIcon brand="instagram" size={14} />
                <strong>10:00</strong>
                <span>Avto-Reel</span>
                <em>{igSlotStatus === "ok" ? "✅ Joylandi" : igSlotStatus === "error" ? "⚠️ Xato" : "⏳ Kutilmoqda"}</em>
              </span>
              {telegramSlots.map((slot) => {
                const slotTone: "ok" | "error" | "pending" =
                  slot.status === "completed"
                    ? "ok"
                    : slot.status === "failed" || slot.status === "cancelled"
                      ? "error"
                      : "pending";
                return (
                  <button
                    key={slot.id}
                    type="button"
                    className={`planner-auto-slot is-${slotTone}`}
                    onClick={() => setSelectedTask(slot)}
                  >
                    <BrandIcon brand="telegram" size={14} />
                    <strong>{formatTime(slot.scheduledAt, tz)}</strong>
                    <em>{slotTone === "ok" ? "✅ Joylandi" : slotTone === "error" ? "⚠️ Xato" : "⏳ Kutilmoqda"}</em>
                  </button>
                );
              })}
            </div>
          </Card>
        );
      })()}

      {/* Weekly Calendar Strip */}
      <Card className="planner-calendar">
        <div className="planner-calendar-header">
          <div className="planner-calendar-title">
            <CalendarDays size={19} aria-hidden="true" />
            <strong>{formatUzLongDate(selectedDate)}</strong>
          </div>
          <div className="planner-calendar-actions">
            <Button
              variant="ghost"
              aria-label="Oldingi hafta"
              onClick={() => setSelectedDate(addDays(selectedDate, -7))}
            >
              <ChevronLeft size={18} />
            </Button>
            <Button variant="secondary" onClick={() => setSelectedDate(today)}>
              Bugun
            </Button>
            <Button
              variant="ghost"
              aria-label="Keyingi hafta"
              onClick={() => setSelectedDate(addDays(selectedDate, 7))}
            >
              <ChevronRight size={18} />
            </Button>
          </div>
        </div>
        <div className="planner-week">
          {week.map((date, index) => (
            <button
              type="button"
              key={date}
              aria-pressed={date === selectedDate}
              aria-label={formatUzLongDate(date)}
              className={`planner-day ${date === selectedDate ? "is-selected" : ""} ${date === today ? "is-today" : ""}`}
              onClick={() => setSelectedDate(date)}
            >
              <span>{weekdays[index]}</span>
              <strong>{Number(date.slice(-2))}</strong>
            </button>
          ))}
        </div>
      </Card>

      {/* Top 3 Content-Focused Summary Cards */}
      {currentResult && !currentResult.error && (
        <div className="planner-day-summary">
          <article className="planner-kpi planner-kpi--violet">
            <div className="planner-kpi-head">
              <span>Bugungi nashrlar</span>
              <span className="planner-kpi-icon planner-kpi-icon--violet">
                <Sparkles size={15} aria-hidden="true" />
              </span>
            </div>
            <strong>{contentTasks.length}</strong>
            <small>
              Telegram {telegramCount} · Instagram {instagramCount}
            </small>
          </article>

          <article className="planner-kpi planner-kpi--amber">
            <div className="planner-kpi-head">
              <span>Rejada</span>
              <span className="planner-kpi-icon planner-kpi-icon--amber">
                <Clock size={15} aria-hidden="true" />
              </span>
            </div>
            <strong>{contentTasks.filter((item) => item.status === "scheduled").length}</strong>
            <small>Navbatdagi kontent slotlari</small>
          </article>

          <article className="planner-kpi planner-kpi--emerald">
            <div className="planner-kpi-head">
              <span>Bajarildi</span>
              <span className="planner-kpi-icon planner-kpi-icon--emerald">
                <CheckCircle2 size={15} aria-hidden="true" />
              </span>
            </div>
            <strong>{contentTasks.filter((item) => item.status === "completed").length}</strong>
            <small>Muvaffaqiyatli yakunlangan</small>
          </article>
        </div>
      )}

      {/* Pill Filter Tabs: Barchasi | Telegram | Instagram | Tizim */}
      <div className="planner-toolbar">
        <div className="planner-tabs" role="tablist" aria-label="Jadval filtri">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "all"}
            className={`planner-tab ${activeTab === "all" ? "is-active" : ""}`}
            onClick={() => setActiveTab("all")}
          >
            <span>Barchasi</span>
            <span className="planner-tab-count">{contentTasks.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "telegram"}
            className={`planner-tab planner-tab--telegram ${activeTab === "telegram" ? "is-active" : ""}`}
            onClick={() => setActiveTab("telegram")}
          >
            <BrandIcon brand="telegram" size={14} />
            <span>Telegram</span>
            <span className="planner-tab-count">{telegramCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "instagram"}
            className={`planner-tab planner-tab--instagram ${activeTab === "instagram" ? "is-active" : ""}`}
            onClick={() => setActiveTab("instagram")}
          >
            <BrandIcon brand="instagram" size={14} />
            <span>Instagram</span>
            <span className="planner-tab-count">{instagramCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "system"}
            className={`planner-tab planner-tab--system ${activeTab === "system" ? "is-active" : ""}`}
            onClick={() => setActiveTab("system")}
          >
            <Cpu size={13} aria-hidden="true" />
            <span>Tizim</span>
            <span className="planner-tab-count">{systemTasks.length}</span>
          </button>
        </div>
        <span className="planner-tz-pill">{tz}</span>
      </div>

      {currentResult?.schedulerEnabled === false && (
        <div className="planner-warning">
          <strong>Avtomatik ishlar o‘chirilgan</strong>
          <p>Rejalashtirilgan avtomatik vazifalar hozir ishga tushmaydi.</p>
          <Link to="/settings?section=automation">Avtomatlashtirish sozlamalari</Link>
        </div>
      )}

      {notice && (
        <p role="status" className={`planner-notice ${notice.tone === "ok" ? "is-ok" : "is-error"}`}>
          {notice.text}
        </p>
      )}

      {!authorized ? (
        <Card className="planner-empty">
          <CalendarDays size={36} />
          <h3>Backend qulflangan</h3>
          <p>Sozlamalarda backendni oching.</p>
        </Card>
      ) : !currentResult ? (
        <Card>
          <p role="status" className="planner-loading">
            Jadval yuklanmoqda…
          </p>
        </Card>
      ) : currentResult.error ? (
        <Card>
          <p role="alert" className="planner-notice is-error">
            {currentResult.error}
          </p>
        </Card>
      ) : visibleTasks.length === 0 ? (
        <Card className="planner-empty">
          <CalendarDays size={36} />
          <h3>
            {activeTab === "system"
              ? "Tizim vazifalari yo‘q"
              : "Rejalashtirilgan nashrlar yo‘q"}
          </h3>
          <p>Ushbu sana uchun jadval bo‘sh.</p>
          {activeTab !== "system" && (
            <Button variant="secondary" onClick={() => void openScheduleEditor()}>
              <SlidersHorizontal size={15} />
              Nashr vaqtlarini sozlash
            </Button>
          )}
        </Card>
      ) : (
        <div className="planner-task-list">
          {visibleTasks.map((task) => {
            const channelTone = isSystemTask(task)
              ? "system"
              : task.platform === "instagram"
                ? "instagram"
                : "telegram";
            const reasonUz = translateFailureReason(task.failureReason);
            return (
              <Card
                key={task.id}
                className={`planner-task planner-task--${channelTone} is-clickable`}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedTask(task)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedTask(task);
                  }
                }}
              >
                <div className="planner-task-time">
                  <Clock size={14} aria-hidden="true" />
                  <span>{formatTime(task.scheduledAt, tz)}</span>
                </div>

                <div className="planner-task-channel" aria-hidden="true">
                  {channelTone === "telegram" ? (
                    <BrandIcon brand="telegram" size={16} />
                  ) : channelTone === "instagram" ? (
                    <BrandIcon brand="instagram" size={16} />
                  ) : (
                    <Cpu size={15} />
                  )}
                </div>

                <div className="planner-task-info">
                  <h3>{task.title}</h3>
                  <p>
                    {channelTone === "telegram"
                      ? "Telegram"
                      : channelTone === "instagram"
                        ? "Instagram"
                        : "Ichki tizim"}{" "}
                    · {task.assignedAgent}
                  </p>
                  {reasonUz && (
                    <div className="planner-task-failure" role="alert">
                      <AlertTriangle size={13} aria-hidden="true" />
                      <span>{reasonUz}</span>
                    </div>
                  )}
                </div>

                <span className="planner-task-status" data-status={task.status}>
                  {taskStatusLabels[task.status]}
                </span>

                {task.canCancel && task.status === "scheduled" && (
                  <Button
                    variant="ghost"
                    disabled={!!cancelling}
                    onClick={(event) => {
                      event.stopPropagation();
                      void cancelSchedule(task.id);
                    }}
                  >
                    Bekor qilish
                  </Button>
                )}

                <ChevronRight size={16} className="planner-task-chevron" aria-hidden="true" />
              </Card>
            );
          })}
        </div>
      )}

      {/* Task Detail Modal */}
      {selectedTask && (() => {
        const tone = isSystemTask(selectedTask)
          ? "system"
          : selectedTask.platform === "instagram"
            ? "instagram"
            : "telegram";
        const reasonUz = translateFailureReason(selectedTask.failureReason);
        const telegramTab =
          selectedTask.status === "completed"
            ? "published"
            : selectedTask.status === "failed"
              ? "drafts"
              : "scheduled";
        return (
          <div
            className="planner-modal-backdrop"
            role="presentation"
            onClick={() => setSelectedTask(null)}
          >
            <div
              className={`planner-modal planner-modal--${tone}`}
              role="dialog"
              aria-modal="true"
              aria-labelledby="planner-modal-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="planner-modal-head">
                <div className="planner-modal-meta">
                  <span className={`planner-modal-channel planner-modal-channel--${tone}`}>
                    {tone === "telegram" ? (
                      <BrandIcon brand="telegram" size={15} />
                    ) : tone === "instagram" ? (
                      <BrandIcon brand="instagram" size={15} />
                    ) : (
                      <Cpu size={14} />
                    )}
                    {tone === "telegram"
                      ? "Telegram"
                      : tone === "instagram"
                        ? "Instagram"
                        : "Ichki tizim"}
                  </span>
                  <span className="planner-modal-clock">
                    <Clock size={13} aria-hidden="true" />
                    {formatTime(selectedTask.scheduledAt, tz)}
                  </span>
                  <span className="planner-task-status" data-status={selectedTask.status}>
                    {taskStatusLabels[selectedTask.status]}
                  </span>
                </div>
                <button
                  type="button"
                  className="planner-editor-close"
                  aria-label="Yopish"
                  onClick={() => setSelectedTask(null)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="planner-modal-body">
                <h2 id="planner-modal-title">{selectedTask.title}</h2>
                <p className="planner-modal-sub">
                  {formatUzLongDate(selectedDate)} · {selectedTask.assignedAgent} · {tz}
                </p>

                {reasonUz && (
                  <div className="planner-modal-alert" role="alert">
                    <AlertTriangle size={15} aria-hidden="true" />
                    <div>
                      <strong>Sabab</strong>
                      <p>{reasonUz}</p>
                    </div>
                  </div>
                )}

                {tone === "instagram" && (
                  <p className="planner-modal-note">
                    {selectedTask.status === "completed"
                      ? "Bugungi Instagram nashri muvaffaqiyatli yakunlangan. Batafsil ko‘rish uchun Instagram Studio’ni oching."
                      : "Reels g‘oyasi, Flow promptlari va video yuklash bosqichlarini Instagram Studio’da boshqarishingiz mumkin."}
                  </p>
                )}
              </div>

              <div className="planner-modal-actions">
                {tone === "instagram" ? (
                  <Button
                    onClick={() => {
                      setSelectedTask(null);
                      navigate("/studio?channel=instagram&tab=reel");
                    }}
                  >
                    Instagram Studio’da ochish
                  </Button>
                ) : tone === "telegram" ? (
                  <Button
                    onClick={() => {
                      setSelectedTask(null);
                      navigate(`/studio?channel=telegram&tab=${telegramTab}`);
                    }}
                  >
                    Kontent studiyasida ochish
                  </Button>
                ) : null}

                {tone !== "system" && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setSelectedTask(null);
                      void openScheduleEditor(true);
                    }}
                  >
                    <SlidersHorizontal size={14} aria-hidden="true" />
                    Vaqtni o‘zgartirish
                  </Button>
                )}

                <Button variant="ghost" onClick={() => setSelectedTask(null)}>
                  Yopish
                </Button>
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
}
