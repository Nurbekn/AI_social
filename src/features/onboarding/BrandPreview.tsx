import { Orbit } from 'lucide-react';

export function BrandPreview({
  name,
  topics,
  audience,
  tone,
  language,
}: {
  name: string;
  topics: string;
  audience: string;
  tone: string;
  language: string;
}) {
  const languages: Record<string, string> = {
    uz: 'O‘zbekcha',
    en: 'English',
    ru: 'Русский',
  };

  return (
    <article className="brand-preview">
      <header>
        <span className="brand-preview-icon">
          <Orbit size={24} />
        </span>

        <div>
          <h3>Atlas — Brand Preview</h3>
          <small>AI jamoangiz uchun brend konteksti</small>
        </div>
      </header>

      <p>
        <strong>{name || 'Brendingiz'}</strong> uchun
        agentlar quyidagi yo‘nalishlarda ishlaydi:
      </p>

      <div className="brand-preview-topics">
        {topics.split(',')
          .map(item => item.trim())
          .filter(Boolean)
          .map((item, index) => (
            <span key={`${item}-${index}`}>{item}</span>
          ))}
      </div>

      <dl>
        <dt>Auditoriya</dt>
        <dd>{audience || 'Tanlanmagan'}</dd>

        <dt>Kontent uslubi</dt>
        <dd>{tone || 'Tanlanmagan'}</dd>

        <dt>Til</dt>
        <dd>{languages[language] ?? language}</dd>

        <dt>Qamrov</dt>
        <dd>Asosiy mavzular, O‘zbekiston va jahon</dd>
      </dl>

      <small>
        Sozlamalaringiz asosida avtomatik shakllantirilgan
        ko‘rinish. AI so‘rovi ishlatilmaydi.
      </small>
    </article>
  );
}
