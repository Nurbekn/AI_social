import { lazy } from 'react';

import {
  HashRouter,
  Navigate,
  Route,
  Routes,
} from 'react-router-dom';

import { DesktopLayout } from '../layouts/DesktopLayout';
import { navigation } from '../layouts/navigation';
import { WorkspaceEntry } from '../features/onboarding/WorkspaceEntry';

const AtlasPage = lazy(() =>
  import('../features/atlas/AtlasPage')
    .then(m => ({ default: m.AtlasPage }))
);
const AgentsPage = lazy(() =>
  import('../features/agents/AgentsPage')
    .then(m => ({ default: m.AgentsPage }))
);
const AgentProfilePage = lazy(() =>
  import('../features/agents/AgentProfilePage')
    .then(m => ({ default: m.AgentProfilePage }))
);
const AgentBuilderPage = lazy(() =>
  import('../features/agents/AgentBuilderPage')
    .then(m => ({ default: m.AgentBuilderPage }))
);
const AgentChatPage = lazy(() =>
  import('../features/agents/AgentChatPage')
    .then(m => ({ default: m.AgentChatPage }))
);
const PlannerPage = lazy(() =>
  import('../features/planner/PlannerPage')
    .then(m => ({ default: m.PlannerPage }))
);
const StudioPage = lazy(() =>
  import('../features/studio/StudioPage')
    .then(m => ({ default: m.StudioPage }))
);
const IntelligencePage = lazy(() =>
  import('../features/intelligence/IntelligencePage')
    .then(m => ({ default: m.IntelligencePage }))
);
const GrowthPage = lazy(() =>
  import('../features/growth/GrowthPage')
    .then(m => ({ default: m.GrowthPage }))
);
const InboxPage = lazy(() =>
  import('../features/inbox/InboxPage')
    .then(m => ({ default: m.InboxPage }))
);
const PlatformPage = lazy(() =>
  import('../features/platforms/PlatformPage')
    .then(m => ({ default: m.PlatformPage }))
);
const ChannelsPage = lazy(() =>
  import('../features/platforms/ChannelsPage')
    .then(m => ({ default: m.ChannelsPage }))
);
const SettingsPage = lazy(() =>
  import('../features/system/SettingsCenter')
    .then(m => ({ default: m.SettingsCenter }))
);

function PendingPage({ title }: { title: string }) {
  return (
    <section>
      <h1>{title}</h1>
      <p>Ushbu modul hali ishlab chiqilmagan.</p>
    </section>
  );
}

export function AppRouter() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<DesktopLayout />}>
          <Route index element={<WorkspaceEntry><AtlasPage /></WorkspaceEntry>} />
          <Route path="agents" element={<AgentsPage />} />
          <Route path="agents/new" element={<AgentBuilderPage />} />
          <Route path="agents/:agentId/chat" element={<AgentChatPage />} />
          <Route path="agents/:agentId" element={<AgentProfilePage />} />
          <Route path="planner" element={<PlannerPage />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="studio/video" element={<Navigate to="/studio?channel=instagram&tab=reel" replace />} />
          <Route path="studio/content-bank" element={<Navigate to="/studio" replace />} />
          <Route path="intelligence" element={<IntelligencePage />} />
          <Route path="growth" element={<GrowthPage />} />
          <Route path="inbox" element={<InboxPage />} />
          <Route path="telegram" element={<PlatformPage platform="telegram" />} />
          <Route path="instagram" element={<PlatformPage platform="instagram" />} />
          <Route path="channels" element={<ChannelsPage />} />
          <Route path="automation" element={<Navigate to="/settings?section=automation" replace />} />
          <Route path="settings" element={<SettingsPage />} />
          {navigation.flatMap(group => group.items)
            .filter(item => !["/", "/agents", "/planner", "/studio", "/studio/content-bank", "/intelligence", "/growth", "/inbox", "/telegram", "/instagram", "/channels", "/automation", "/settings"].includes(item.path))
            .map(item => <Route key={item.path} path={item.path} element={<PendingPage title={item.label} />} />)}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
