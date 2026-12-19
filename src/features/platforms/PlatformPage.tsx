import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Fingerprint, Plug, RefreshCw, Workflow } from "lucide-react";

import { BrandIcon } from '../../components/ui/BrandIcon';
import { TelegramCommunityPanel } from '../system/TelegramCommunityPanel';
import { TelegramBotBuilder } from '../system/TelegramBotBuilder';
import { InstagramCommunityPanel } from '../system/InstagramCommunityPanel';
import { InstagramInbox } from '../system/InstagramInbox';
import { IntegrationTargetSettings } from '../system/IntegrationTargetSettings';
import '../system/settings.css';

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { getPlatformConfiguration } from "../../services/platformApi";
import { useOwnerSession } from '../../services/apiClient';
import { connectionLabels, modeLabels } from "./platform.types";
import type { BrandDNA, Platform, PlatformConfiguration } from "./platform.types";
import "./platforms.css";

type Result =
  | { status: "loading" }
  | { status: "success"; configuration: PlatformConfiguration }
  | { status: "error"; message: string };

const platformNames = { telegram: "Telegram", instagram: "Instagram" };

function BrandDetails({ brand }: { brand: BrandDNA }) {
  const fields = [
    { label: "Brend", value: brand.name },
    { label: "Auditoriya", value: brand.audience },
    { label: "Til", value: brand.language },
    { label: "Uslub", value: brand.tone },
  ];
  return <>
    <dl className="brand-fields">{fields.map((field) => <div key={field.label}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}</dl>
    {brand.keywords.length > 0 && <p>{brand.keywords.join(', ')}</p>}
    {brand.rules && <p>{brand.rules}</p>}
  </>;
}

export function PlatformPage({ platform }: { platform: Platform }) {
  const [params, setParams] = useSearchParams();
  const [revision, setRevision] = useState(0);
  const tabs = [
    { id: 'overview', label: 'Umumiy holat' },
    { id: 'connection', label: 'Kanal ulash' },
    { id: 'community', label: 'Izohlar' },
    platform === 'telegram' ? { id: 'bot', label: 'Bot sozlamalari' } : { id: 'inbox', label: 'Xabarlar' },
  ];
  const current = tabs.find(tab => tab.id === params.get('tab')) ?? tabs[0];
  return <div className="platform-workspace">
    <Link to="/channels" className="agent-back-link">← Barcha kanallar</Link>
    <nav className="platform-tabs" aria-label={`${platformNames[platform]} bo‘limlari`}>
      {tabs.map(tab => <button type="button" key={tab.id} data-selected={current.id === tab.id} aria-pressed={current.id === tab.id} onClick={() => setParams({ tab: tab.id })}>{tab.label}</button>)}
    </nav>
    {current.id === 'overview' ? <PlatformWorkspace key={`${platform}-${revision}`} platform={platform} /> : <section className="platform-subpage">
      <header className="platform-subpage-header"><BrandIcon brand={platform} size={42} /><h1>{platformNames[platform]}</h1></header>
      {current.id === 'community' && (platform === 'telegram' ? <TelegramCommunityPanel /> : <InstagramCommunityPanel />)}
      {current.id === 'bot' && platform === 'telegram' && <TelegramBotBuilder />}
      {current.id === 'inbox' && platform === 'instagram' && <InstagramInbox />}
      {current.id === 'connection' && <IntegrationTargetSettings platform={platform} onSaved={() => { setRevision(value => value + 1); setParams({ tab: 'overview' }); }} />}
    </section>}
  </div>;
}

function PlatformWorkspace({ platform }: { platform: Platform }) {
  const navigate = useNavigate();
  const authorized = useOwnerSession();
  const [result, setResult] = useState<Result>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  const name = platformNames[platform];

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    getPlatformConfiguration(platform, controller.signal)
      .then((configuration) => { if (!controller.signal.aborted) setResult({ status: "success", configuration }); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ status: "error", message: error instanceof Error ? error.message : "Noma’lum xatolik" });
      });
    return () => controller.abort();
  }, [authorized, platform, revision]);

  const config = result.status === "success" ? result.configuration : null;
  function refresh() {
    setResult({ status: "loading" });
    setRevision((current) => current + 1);
  }
  return <section className="platform-page">
    <header className="platform-header">
      <div className="platform-identity"><BrandIcon brand={platform} size={44} /><div><h1>{name}</h1><p>{config?.username ? `@${config.username.replace(/^@+/, "")}` : "Platforma boshqaruvi"}</p></div></div>
      <div className="platform-actions">
        <Button variant="secondary" disabled={!authorized || result.status === "loading"} onClick={refresh} aria-label="Holatni yangilash"><RefreshCw size={17} /></Button>
        <Button onClick={() => navigate('/settings?section=automation')}>Nashr sozlamalari</Button>
      </div>
    </header>

    {!authorized ? <Card className="platform-notice"><Plug size={20} /><p>Sozlamalarda backendni oching.</p></Card>
      : result.status === "loading" ? <Card><p role="status">Platforma ma’lumotlari yuklanmoqda...</p></Card>
        : result.status === "error" ? <Card><p role="alert">{result.message}</p></Card> : null}

    <div className="platform-overview">
      <Card className="platform-panel">
        <h2><Plug size={20} />Integratsiya</h2>
        <span className="platform-connection" data-status={config?.connection ?? "unknown"}>{connectionLabels[config?.connection ?? "unknown"]}</span>
        {config?.accountName && <p>{config.accountName}</p>}
        {config?.connection === 'error' && <p role="status">Ulanishni tekshirib bo‘lmadi. Hisob sozlamalari va internet ulanishini tekshiring.</p>}
        {config?.connection === 'connected' && <dl className="platform-permissions">
          <dt>Nashr</dt><dd>{config.canPublish && config.publishingEnabled ? 'Ruxsat berilgan' : 'O‘chiq yoki ruxsat yetishmaydi'}</dd>
          {platform === 'telegram' && <>
            <dt>Bot roli</dt><dd>{config.channelRole ?? 'Noma’lum'}</dd>
            <dt>Muhokama guruhi</dt><dd>{config.linkedDiscussion ?? 'Topilmadi'}</dd>
          </>}
          <dt>Analitika</dt><dd>{platform === 'telegram' ? 'A’zolar soni' : 'Ulangan hisobda mavjud post metrikalari'}</dd>
          <dt>Izohlar</dt><dd><button className="settings-button" onClick={() => navigate(`/${platform}?tab=community`)}>Izohlar boshqaruvchisi</button></dd>
        </dl>}
        {config?.lastCheckedAt && <small>Oxirgi tekshiruv: {new Date(config.lastCheckedAt).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" })}</small>}
        <Button variant="secondary" onClick={() => navigate(`/${platform}?tab=connection`)}>Integratsiyani boshqarish</Button>
      </Card>
      <Card className="platform-panel">
        <h2><Workflow size={20} />Ish rejimi</h2>
        <strong className="platform-mode">{config?.mode ? modeLabels[config.mode] : "Belgilanmagan"}</strong>
        <p>{config?.mode === "autonomous" ? "Ruxsat etilgan avtomatik ish rejimi." : config?.mode === "copilot" ? "So‘rov asosidagi yordamchi rejim." : "Ish rejimini sozlamalarda belgilang."}</p>
        <Button variant="secondary" onClick={() => navigate('/settings?section=automation')}>Rejimni boshqarish</Button>
      </Card>
    </div>

    <Card className="platform-panel">
      <div className="brand-header"><h2><Fingerprint size={22} />Brend profili</h2><Button variant="secondary" onClick={() => navigate('/intelligence')}>Brendlar</Button></div>
      {config?.brand ? <BrandDetails brand={config.brand} /> : <div className="brand-empty"><Fingerprint size={40} /><h3>Yagona brend profili tanlanmagan</h3><p>Brend maqsadi, auditoriyasi va uslubini Atlas orqali shakllantiring.</p></div>}
    </Card>
  </section>;
}
