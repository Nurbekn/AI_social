/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { Orbit, Fingerprint, Radio, BrainCircuit, CalendarClock, ShieldCheck, ArrowRight, ArrowLeft } from 'lucide-react';
import { appConfig } from '../../app/config';
import { setupApi, type SetupStatus, type SetupBrand, type SetupPlatform, type SetupValidation, type SetupPayload } from '../../services/setupApi';
import { IntegrationTargetSettings } from '../system/IntegrationTargetSettings';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { AiConfiguration } from '../providers/AiConfiguration';
import { SetupChoices } from './SetupChoices';
import { BrandEditorialRules } from './BrandEditorialRules';
import { ScheduleStep } from './ScheduleStep';
import { LaunchStep } from './LaunchStep';
import { BrandPreview } from './BrandPreview';
import { readSetupDraft, saveSetupDraft, clearSetupDraft } from './setupDraft';
import '../system/settings.css';
import './setup.css';

const topicOptions = [
  'AI', 'IT', 'Dasturlash', 'Texnologiya', 'Biznes', 'Marketing',
  'Ta’lim', 'Salomatlik', 'Startaplar', 'Iqtisodiyot', 'Sport',
  'Yangiliklar', 'Moliya', 'Ilm-fan', 'Sayohat', 'Dizayn',
];

const audienceOptions = [
  'Yoshlar', 'Talabalar', 'Dasturchilar', 'IT ixlosmandlari',
  'Boshlovchilar', 'Mutaxassislar', 'Tadbirkorlar', 'O‘qituvchilar',
  'Ota-onalar', 'Keng auditoriya',
];

const toneOptions = [
  'Professional', 'Sodda va tushunarli', 'Do‘stona', 'Rasmiy',
  'Qisqa va aniq', 'Analitik', 'Motivatsion', 'Zamonaviy',
  'Ta’limiy', 'Kreativ',
];

const steps = [
  { name: 'Brend', icon: Fingerprint }, { name: 'Kanallar', icon: Radio },
  { name: 'AI modellari', icon: BrainCircuit }, { name: 'Jadval', icon: CalendarClock },
  { name: 'Start', icon: ShieldCheck },
];

export function SetupWizard({ status, onStarted }: { status: SetupStatus; onStarted: () => void }) {
  const existing = status.brands.find((brand) => brand.name.toLowerCase() === appConfig.workspace.brandName.toLowerCase()) ?? status.brands[0];
  const [draft] = useState(readSetupDraft);
  const [step, setStep] = useState(draft?.step ?? 0);
  const [selected, setSelected] = useState<SetupBrand | undefined>(
    draft ? draft.selected ?? undefined : existing,
  );
  const [name, setName] = useState(draft?.name ?? existing?.name ?? '');
  const [audience, setAudience] = useState(draft?.audience ?? existing?.audience ?? '');
  const [tone, setTone] = useState(draft?.tone ?? existing?.tone ?? '');
  const [language, setLanguage] = useState(
    draft?.language ?? existing?.language ?? 'uz',
  );
  const [topics, setTopics] = useState(draft?.topics ?? existing?.keywords.join(', ') ?? '');
  const [rules, setRules] = useState(draft?.rules ?? existing?.rules ?? '');
  const [channels, setChannels] = useState<SetupPlatform[]>(
    draft?.channels ?? (status.channels.length ? status.channels : ['telegram']),
  );
  const [verifiedChannels, setVerifiedChannels] = useState<Record<SetupPlatform, boolean>>({ telegram: false, instagram: false });
  const [primary, setPrimary] = useState<SetupPlatform>(
    draft?.primary ?? status.channels[0] ?? 'telegram',
  );
  const [channelTimes, setChannelTimes] = useState<Record<SetupPlatform, string[]>>(() => {
    const initial = { telegram: ['09:00', '18:00'], instagram: ['12:00'] };
    if (draft?.times.length) initial[draft.primary] = draft.times;
    for (const schedule of draft?.schedules ?? status.schedules ?? [])
      initial[schedule.platform] = schedule.times;
    return initial;
  });
  const [interval, setInterval] = useState(
    draft?.interval ?? status.researchIntervalHours,
  );
  const [resumeExisting, setResumeExisting] = useState(draft?.resumeExisting ?? false);
  const [mode, setMode] = useState<'COPILOT' | 'AUTONOMOUS'>(draft?.mode ?? 'COPILOT');
  const [allowTextOnly, setAllowTextOnly] = useState(draft?.allowTextOnly ?? false);
  const [ownerAlerts, setOwnerAlerts] = useState(draft?.ownerAlerts ?? false);
  const [autoRender, setAutoRender] = useState(draft?.autoRender ?? false);
  const [draftSaved, setDraftSaved] = useState(false);
  const setupFinished = useRef(false);
  const [validation, setValidation] = useState<SetupValidation>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (setupFinished.current || status.completed) return;
    setDraftSaved(saveSetupDraft({
      step,
      selected: selected ?? null,
      name,
      audience,
      tone,
      language,
      topics,
      rules,
      channels,
      primary,
      times: channelTimes[primary],
      schedules: channels.map(platform => ({ platform, times: channelTimes[platform] })),
      interval,
      mode,
      resumeExisting,
      allowTextOnly,
      ownerAlerts,
      autoRender,
    }));
  }, [step, selected, name, audience, tone, language, topics, rules,
    channels, primary, channelTimes, interval, mode, resumeExisting,
    allowTextOnly, ownerAlerts, autoRender, status.completed]);

  function selectBrand(id: string) {
    const brand = status.brands.find((item) => item.id === id);
    setSelected(brand); setName(brand?.name ?? ''); setAudience(brand?.audience ?? '');
    setTone(brand?.tone ?? ''); setLanguage(brand?.language ?? 'uz');
    setTopics(brand?.keywords.join(', ') ?? ''); setRules(brand?.rules ?? ''); setValidation(undefined);
  }
  function toggleChannel(channel: SetupPlatform) {
    setVerifiedChannels(old => ({ ...old, [channel]: false }));
    setValidation(undefined);
    const next = channels.includes(channel) ? channels.filter((item) => item !== channel) : [...channels, channel];
    setChannels(next);
    if (!next.includes(primary) && next.length) setPrimary(next[0]);
    setValidation(undefined);
  }
  function payload(): SetupPayload {
    return {
      ...(selected ? { brandId: selected.id, expectedBrandRevision: selected.revision } : {}),
      expectedPolicyRevision: validation?.revision,
      name, audience, tone, language,
      keywords: [...new Set(topics.split(',').map((topic) => topic.trim()).filter(Boolean))],
      rules, channels, primaryChannel: primary, publishTimes: channelTimes[primary],
      schedules: channels.map(platform => ({ platform, times: channelTimes[platform] })),
      researchIntervalHours: interval, mode, resumeExisting, allowTextOnly, ownerAlerts, autoRender,
    };
  }
  const keywords = payload().keywords;
  const brandValid = name.trim().length >= 3 && name.trim().length <= 32 && !!audience.trim() && audience.length <= 500 && !!tone.trim() && tone.length <= 300 && rules.length <= 600 && keywords.length > 0 && keywords.length <= 20 && keywords.every(topic => topic.length <= 50) && ['uz', 'en'].includes(language);
  const scheduleValid = channels.every(platform => {
    const times = channelTimes[platform];
    return times.length >= 1 && times.length <= 4 && times.every((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) && new Set(times).size === times.length;
  });
  const canContinue = step === 0 ? brandValid : step === 1 ? channels.length > 0 && channels.every(platform => verifiedChannels[platform]) : step === 3 ? scheduleValid : true;

  async function check() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(''); setValidation(undefined);
    try { setValidation(await setupApi.check(payload())); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Tekshiruv bajarilmadi.'); }
    finally { lock.current = false; setBusy(false); }
  }
  const checkOnLaunch = useEffectEvent(() => void check());
  useEffect(() => {
    if (step === 4) checkOnLaunch();
  }, [step, resumeExisting]);

  async function start() {
    if (lock.current || !validation?.ready) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const result = await setupApi.start(payload());
      if (result.completed) {
        setupFinished.current = true;
        clearSetupDraft();
        onStarted();
      } else {
        setValidation(result.validation);
      }
    }
    catch (failure) { setValidation(undefined); setError(failure instanceof Error ? failure.message : 'Jamoani ishga tushirib bo‘lmadi.'); }
    finally { lock.current = false; setBusy(false); }
  }

  return <section className="setup-page">
    <header className="setup-welcome"><Orbit size={38} color="#a78bfa" /><div><h1>Welcome to AI OS</h1><p>AI jamoangizni ishga tayyorlang.</p></div></header>
    <nav className="setup-progress">{steps.map((item, index) => { const Icon = item.icon; return <div key={item.name} data-current={step === index} data-done={index < step}><Icon size={22} /><span>{item.name}</span></div>; })}</nav>
    <div className="setup-content">
      {step === 0 && <div className="setup-fields">
        <h2>Brendingiz haqida</h2>
        {status.brands.length > 0 && <label>Mavjud brend<select value={selected?.id ?? ''} onChange={(event) => selectBrand(event.target.value)}><option value="">Yangi brend yaratish</option>{status.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label>}
        <div className="brand-identity">
          <div className="brand-avatar">
            {name.trim().charAt(0).toUpperCase() || 'B'}
          </div>
          <label>
            Brend nomi
            <input
              value={name}
              maxLength={32}
              placeholder="Brendingiz nomi"
              onChange={event => {
                setName(event.target.value);
                setValidation(undefined);
              }}
            />
          </label>
        </div>
        <SetupChoices label="Asosiy yo‘nalishlar" options={topicOptions} value={topics} maxItems={20} maxLength={1038} onChange={(value) => { setTopics(value); setValidation(undefined); }} />
        <SetupChoices label="Auditoriya" options={audienceOptions} value={audience} maxLength={500} onChange={(value) => { setAudience(value); setValidation(undefined); }} />
        <SetupChoices label="Kontent uslubi" options={toneOptions} value={tone} maxLength={300} onChange={(value) => { setTone(value); setValidation(undefined); }} />
        <label>Kontent tili<select value={language} onChange={(event) => { setLanguage(event.target.value); setValidation(undefined); }}><option value="uz">O‘zbekcha</option><option value="en">English</option></select></label>
        <BrandEditorialRules
          value={rules}
          onChange={value => {
            setRules(value);
            setValidation(undefined);
          }}
        />
        <BrandPreview
          name={name}
          topics={topics}
          audience={audience}
          tone={tone}
          language={language}
        />
      </div>}
      {step === 1 && (
        <div className="setup-fields">
          <div className="setup-channel-heading">
            <h2>Kanallaringizni ulang</h2>
            <p>AI jamoangiz ishlaydigan platformalarni tanlang.</p>
          </div>

          <div className="setup-channel-counter">
            <span>Tekshirilgan kanallar</span>
            <strong>
              {channels.filter(platform => verifiedChannels[platform]).length}
              {' / '}
              {channels.length}
            </strong>
          </div>

          {(['telegram', 'instagram'] as const).map(platform => (
            <div
              className="setup-platform"
              key={platform}
              data-enabled={channels.includes(platform)}
            >
              <div className="setup-platform-heading">
                <BrandIcon brand={platform} size={30} />
                <div>
                  <strong>
                    {platform === 'telegram' ? 'Telegram' : 'Instagram'}
                  </strong>
                  <small>
                    {platform === 'telegram'
                      ? 'Kanal va auditoriya'
                      : 'Postlar va Reels'}
                  </small>
                </div>
                <button
                  type="button"
                  role="switch"
                  className="setup-switch"
                  aria-label={platform}
                  aria-checked={channels.includes(platform)}
                  onClick={() => toggleChannel(platform)}
                >
                  <span />
                </button>
              </div>

              {channels.includes(platform) && (
                <IntegrationTargetSettings
                  platform={platform}
                  onSaved={() => setValidation(undefined)}
                  onConnectionChange={(key, ready) =>
                    setVerifiedChannels(old =>
                      old[key] === ready
                        ? old
                        : { ...old, [key]: ready }
                    )
                  }
                />
              )}
            </div>
          ))}

          {channels.length > 1 && (
            <div className="primary-channel-picker">
              <h4>Asosiy ish platformasi</h4>
              {channels.map(platform => (
                <button
                  type="button"
                  key={platform}
                  data-selected={primary === platform}
                  aria-pressed={primary === platform}
                  onClick={() => {
                    setPrimary(platform);
                    setValidation(undefined);
                  }}
                >
                  <BrandIcon brand={platform} size={28} />
                  <span>
                    {platform === 'telegram' ? 'Telegram' : 'Instagram'}
                  </span>
                  {primary === platform && (
                    <span className="primary-channel-label">Asosiy</span>
                  )}
                </button>
              ))}
              <small>
                Har bir kanalning nashr vaqtlari alohida sozlanadi.
              </small>
            </div>
          )}
        </div>
      )}
      {step === 2 && <div className="setup-fields"><h2>AI akkauntlarini ulang</h2><p>Kamida bitta foydalanishga ruxsat berilgan AI modelini sozlang.</p><AiConfiguration /><small>Pullik API fallback ishlatilmaydi. Mavjud quota cheklovlari saqlanadi.</small></div>}
      {step === 3 && (
        <ScheduleStep
          channelTimes={channelTimes}
          interval={interval}
          mode={mode}
          channels={channels}
          autoRender={autoRender}
          allowTextOnly={allowTextOnly}
          ownerAlerts={ownerAlerts}
          timezone={status.timezone}
          onTimesChange={(platform, times) => {
            setChannelTimes(value => ({ ...value, [platform]: times }));
            setValidation(undefined);
          }}
          onIntervalChange={value => {
            setInterval(value);
            setValidation(undefined);
          }}
          onModeChange={value => {
            setMode(value);
            setValidation(undefined);
          }}
          onAutoRenderChange={value => {
            setAutoRender(value);
            setValidation(undefined);
          }}
          onTextOnlyChange={value => {
            setAllowTextOnly(value);
            setValidation(undefined);
          }}
          onOwnerAlertsChange={value => {
            setOwnerAlerts(value);
            setValidation(undefined);
          }}
        />
      )}
      {step === 4 && (
        <LaunchStep
          config={payload()}
          validation={validation}
          busy={busy}
          onCheck={() => void check()}
          onStart={() => void start()}
          onEdit={value => {
            setValidation(undefined);
            setError('');
            setStep(value);
          }}
          onResumeChange={value => {
            setResumeExisting(value);
            setValidation(undefined);
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </div>
    <footer className="setup-footer"><button className="setup-button" disabled={busy || step === 0} onClick={() => { setValidation(undefined); setError(''); setStep((value) => value - 1); }}><ArrowLeft size={18} />Orqaga</button><small>{step + 1} / {steps.length}</small><span className="setup-save-status" data-saved={draftSaved} role="status">{draftSaved ? '✓ Avtomatik saqlandi' : 'Mahalliy saqlash mavjud emas'}</span>{step < steps.length - 1 && <button className="setup-button setup-next" disabled={busy || !canContinue} onClick={() => { setError(''); setValidation(undefined); setStep((value) => value + 1); }}>Davom etish<ArrowRight size={18} /></button>}</footer>
  </section>;
}
