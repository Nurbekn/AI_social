/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send, RefreshCw } from 'lucide-react';

import { apiRequest } from '../../services/apiClient';
import { contentApi } from '../../services/contentApi';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { formatUzDateTime } from './studioFormat';

type Publication = {
  id: string;
  draftId: string;
  platform: string;
  targetId: string;
  status: string;
  externalId: string | null;
  publishedAt: string | null;
  createdAt: string;
};

const labels: Record<string, string> = {
  PENDING: 'Navbatda',
  PUBLISHING: 'Nashr qilinmoqda',
  PUBLISHED: 'Joylangan',
  FAILED: 'Xatolik',
  UNCERTAIN: 'Tekshirish kerak',
};

export function PublicationHistory({ channel }: { channel?: 'telegram' | 'instagram' } = {}) {
  const [items, setItems] = useState<Publication[]>([]);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [platform, setPlatform] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      apiRequest<Publication[]>('/api/publishing/history'),
      contentApi.list().catch(() => []),
    ]).then(([publications, drafts]) => {
      if (!active) return;
      setItems(publications);
      setTitles(Object.fromEntries(drafts.map(item => [item.id, item.topic])));
    }).catch(() => {
      if (active) setError('Nashrlar tarixi yuklanmadi.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [refresh]);

  const activePlatform = channel ?? platform;
  const filtered = items.filter(item =>
    (!activePlatform || item.platform === activePlatform) &&
    (!status || item.status === status),
  );

  return <section className="publication-history">
    <div className="studio-toolbar">
      <h2>Nashrlar tarixi</h2>
      <button className="ui-button ui-button--secondary" disabled={loading} onClick={() => setRefresh(value => value + 1)}>
        <RefreshCw size={16} />Yangilash
      </button>
    </div>
    <div className="studio-actions studio-filter-bar">
      {!channel && (
        <select className="studio-filter" aria-label="Platforma" value={platform} onChange={event => setPlatform(event.target.value)}>
          <option value="">Barcha platformalar</option>
          <option value="telegram">Telegram</option>
          <option value="instagram">Instagram</option>
        </select>
      )}
      <select className="studio-filter" aria-label="Nashr holati" value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">Barcha holatlar</option>
        {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </div>
    {error ? <p role="alert">{error}</p> : loading ? <div className="aios-skeleton-list" role="status" aria-label="Nashrlar yuklanmoqda"><div className="aios-skeleton-card" /><div className="aios-skeleton-card" /><div className="aios-skeleton-card" /></div> : !filtered.length ? (
      <div className="studio-empty">
        <Send size={36} />
        <h2>Nashrlar topilmadi</h2>
        <p>Post joylanganidan keyin uning natijasi shu yerda ko‘rinadi.</p>
        <Link to="/studio">Postlarga o‘tish</Link>
      </div>
    ) : filtered.map(item => <article key={item.id} className="publication-history-row">
      {(item.platform === 'telegram' || item.platform === 'instagram') && <BrandIcon brand={item.platform} size={32} />}
      <div className="publication-history-info">
        <strong>{titles[item.draftId] ?? 'Saqlangan nashr'}</strong>
        <small>{!channel ? `${item.platform === 'telegram' ? 'Telegram' : item.platform === 'instagram' ? 'Instagram' : item.platform} · ` : ''}{formatUzDateTime(item.publishedAt ?? item.createdAt)}</small>
        <Link to={`/studio?${channel ? `channel=${channel}&` : ''}draft=${item.draftId}`}>Qoralamani ochish</Link>
      </div>
      <span className="publication-history-status" data-status={item.status}>{labels[item.status] ?? item.status}</span>
    </article>)}
    <small className="studio-note">Eng so‘nggi 100 tagacha nashr yozuvi. Holatlar AI OS database ma’lumotlariga asoslangan.</small>
  </section>;
}
