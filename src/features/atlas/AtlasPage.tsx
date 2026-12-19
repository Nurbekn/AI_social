import { useCallback, useState } from 'react';
import { Activity, CheckCircle2, Orbit, PanelRight, SlidersHorizontal } from 'lucide-react';
import { AtlasCanvasDrawer } from './AtlasCanvasDrawer';
import { AtlasCommandPanel } from './AtlasCommandPanel';
import { AtlasModelSelector } from './AtlasModelSelector';
import type { ActiveCanvasItem, AtlasDrawerMode } from './executionMeta';
import { useAtlasDraftStore } from './useAtlasDraftStore';
import './atlas.css';

export function AtlasPage() {
  const [drawerMode, setDrawerMode] = useState<AtlasDrawerMode>('closed');
  const [canvasByConv, setCanvasByConv] = useState<Record<string, ActiveCanvasItem>>({});
  const conversation = useAtlasDraftStore((state) =>
    state.conversations.find((item) => item.id === state.activeId),
  );
  const setModel = useAtlasDraftStore((state) => state.setModel);

  const convId = conversation?.id ?? '';
  const activeCanvas = convId ? (canvasByConv[convId] ?? null) : null;
  const effectiveMode: AtlasDrawerMode =
    drawerMode === 'canvas' && !activeCanvas ? 'closed' : drawerMode;

  const toggleDrawer = useCallback((target: Exclude<AtlasDrawerMode, 'closed'>) => {
    setDrawerMode((current) => (current === target ? 'closed' : target));
  }, []);

  const openCanvas = useCallback(
    (item: ActiveCanvasItem) => {
      if (!convId) return;
      setCanvasByConv((prev) => ({ ...prev, [convId]: item }));
      setDrawerMode('canvas');
    },
    [convId],
  );

  if (!conversation) return <p className="atlas-missing">Suhbat yuklanmadi.</p>;

  return (
    <section className="atlas-page">
      <div className="atlas-shell">
        <header className="atlas-topbar">
          <div className="atlas-topbar-left">
            <span className="atlas-topbar-emblem" aria-hidden="true">
              <Orbit size={18} strokeWidth={1.8} />
            </span>
            <AtlasModelSelector value={conversation.model} onChange={setModel} />
          </div>
          <div className="atlas-topbar-right">
            <button
              type="button"
              className={`atlas-header-pill ${effectiveMode === 'today' ? 'is-active' : ''}`}
              aria-expanded={effectiveMode === 'today'}
              aria-label="Bugungi ishlar"
              title="Bugungi ishlar"
              onClick={() => toggleDrawer('today')}
            >
              <CheckCircle2 size={14} aria-hidden="true" />
              <span>Bugungi ishlar</span>
            </button>
            <button
              type="button"
              className={`atlas-header-pill ${effectiveMode === 'activity' ? 'is-active' : ''}`}
              aria-expanded={effectiveMode === 'activity'}
              aria-label="Jamoa faoliyati"
              title="Jamoa faoliyati"
              onClick={() => toggleDrawer('activity')}
            >
              <Activity size={14} aria-hidden="true" />
              <span>Jamoa faoliyati</span>
            </button>
            <button
              type="button"
              className={`atlas-header-pill ${effectiveMode === 'prompts' ? 'is-active' : ''}`}
              aria-expanded={effectiveMode === 'prompts'}
              aria-label="Promptlar"
              title="Agent promptlari"
              onClick={() => toggleDrawer('prompts')}
            >
              <SlidersHorizontal size={14} aria-hidden="true" />
              <span>Promptlar</span>
            </button>
            {activeCanvas && (
              <button
                type="button"
                className={`atlas-header-pill ${effectiveMode === 'canvas' ? 'is-active' : ''}`}
                aria-expanded={effectiveMode === 'canvas'}
                aria-label="Canvas"
                title="Canvas paneli"
                onClick={() => toggleDrawer('canvas')}
              >
                <PanelRight size={14} aria-hidden="true" />
                <span>Canvas</span>
              </button>
            )}
          </div>
        </header>

        <div className={`atlas-stage ${effectiveMode !== 'closed' ? 'has-drawer' : ''}`}>
          <div className="atlas-chat-column">
            <AtlasCommandPanel
              conversation={conversation}
              activeCanvasTurnId={effectiveMode === 'canvas' ? (activeCanvas?.turnId ?? null) : null}
              onOpenCanvas={openCanvas}
              onAutoCanvas={openCanvas}
            />
          </div>

          <AtlasCanvasDrawer
            mode={effectiveMode}
            canvas={activeCanvas}
            onClose={() => setDrawerMode('closed')}
          />
        </div>
      </div>
    </section>
  );
}
