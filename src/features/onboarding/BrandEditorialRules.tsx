import {
  Target,
  ShieldCheck,
  ChevronDown,
  Check,
} from 'lucide-react';

const goals = [
  'Auditoriyani rivojlantirish',
  'Foydali bilim ulashish',
  'Dolzarb yangiliklarni yoritish',
  'Brend tanilishini oshirish',
  'Mijozlarni jalb qilish',
  'Professional hamjamiyat yaratish',
  'Dasturchilarga foydali bilim berish',
  'AI va texnologik yangiliklarni yoritish',
  'Professional IT hamjamiyat yaratish',
  'O‘zbekiston va jahon trendlarini kuzatish',
];

const preferences = [
  'Tabiiy va insoniy uslubda yozish',
  'Amaliy misollar keltirish',
  'Muhim O‘zbekiston voqealarini yoritish',
  'Mazmunli jahon trendlarini yoritish',
  'Zarurat bo‘lgandagina vizual ishlatish',
  'Ortiqcha emoji va hashtag ishlatmaslik',
];

export function BrandEditorialRules({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const lines = value.split('\n');

  function selected(line: string) {
    return lines.includes(line);
  }

  function nextValue(line: string) {
    return selected(line)
      ? lines.filter(item => item !== line).join('\n')
      : [value.trimEnd(), line]
          .filter(Boolean)
          .join('\n');
  }

  function toggle(line: string) {
    const next = nextValue(line);

    if (next.length <= 600) {
      onChange(next);
    }
  }

  function renderChoice(
    label: string,
    prefix = '',
  ) {
    const line = prefix + label;

    return (
      <button
        type="button"
        key={line}
        className="editorial-choice"
        data-selected={selected(line)}
        aria-pressed={selected(line)}
        disabled={
          !selected(line) && nextValue(line).length > 600
        }
        onClick={() => toggle(line)}
      >
        {selected(line) && <Check size={14} />}
        {label}
      </button>
    );
  }

  return (
    <section className="brand-editorial">
      <div className="brand-section-heading">
        <Target size={22} color="#fb923c" />

        <div>
          <h3>Brendingizning maqsadi</h3>
          <p>AI jamoa nimaga e’tibor qaratishi kerak?</p>
        </div>
      </div>

      <div className="brand-option-grid">
        {goals.map(goal =>
          renderChoice(goal, 'Maqsad: ')
        )}
      </div>

      <details className="brand-advanced">
        <summary>
          <ShieldCheck size={20} />
          Tahririy sozlamalar
          <ChevronDown size={16} />
        </summary>

        <div className="brand-option-grid">
          {preferences.map(rule => renderChoice(rule))}
        </div>

        <label>
          Atlas uchun qo‘shimcha talablar

          <textarea
            rows={6}
            value={value}
            maxLength={600}
            onChange={e => onChange(e.target.value)}
            placeholder="O‘zingizga mos qo‘shimcha qoidalar..."
          />
        </label>

        <small>{value.length} / 600 belgi</small>
      </details>

      <div className="brand-quality-note">
        <ShieldCheck size={19} />

        <p>
          Ishonchli manbalar, faktlarni tekshirish,
          bachkana trendlar va takroriy postlardan qochish
          agentlarning asosiy ish qoidalarida saqlanadi.
        </p>
      </div>
    </section>
  );
}
