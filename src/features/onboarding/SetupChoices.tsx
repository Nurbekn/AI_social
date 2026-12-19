import { useState, useEffect, useRef } from 'react';
import {
  Plus,
  X,
  Search,
  ChevronDown,
  Check,
} from 'lucide-react';

type Props = {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
  maxItems?: number;
  maxLength?: number;
};

export function SetupChoices({
  label,
  options,
  value,
  onChange,
  maxItems = 20,
  maxLength = 500,
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLFieldSetElement>(null);

  useEffect(() => {
    if (!open) return;

    function handleOutside(event: PointerEvent) {
      if (
        containerRef.current &&
        event.target instanceof Node &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
        setQuery('');
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    }

    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const selected = [...new Set(
    value.split(',')
      .map(item => item.trim())
      .filter(Boolean)
  )];

  function contains(text: string) {
    return selected.some(
      item => item.toLowerCase() === text.toLowerCase()
    );
  }

  function canAdd(text: string) {
    return (
      text.length > 0 &&
      text.length <= 50 &&
      !text.includes(',') &&
      !contains(text) &&
      selected.length < maxItems &&
      [...selected, text].join(', ').length <= maxLength
    );
  }

  function add(text: string) {
    if (!canAdd(text)) return;

    onChange([...selected, text].join(', '));
    setQuery('');
  }

  function remove(text: string) {
    onChange(
      selected.filter(item => item !== text).join(', ')
    );
  }

  const filtered = options.filter(option =>
    option.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <fieldset
      ref={containerRef}
      className="brand-selector"
    >
      <legend>{label}</legend>

      <div className="brand-selected">
        {selected.map(item => (
          <button
            type="button"
            className="brand-chip"
            key={item}
            aria-label={`${item}: olib tashlash`}
            onClick={() => remove(item)}
          >
            {item}
            <X size={13} />
          </button>
        ))}

        <button
          type="button"
          className="brand-add"
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          <Plus size={15} />
          Qo‘shish
          <ChevronDown
            size={14}
            className={open ? 'brand-rotate' : ''}
          />
        </button>
      </div>

      {open && (
        <div className="brand-options">
          <div className="brand-search">
            <Search size={17} />

            <input
              value={query}
              maxLength={50}
              aria-label={`${label}: qidirish`}
              placeholder="Qidiring yoki yangi variant yozing"
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  add(query.trim());
                }
              }}
            />
          </div>

          <div className="brand-option-grid">
            {filtered.map(option => (
              <button
                type="button"
                key={option}
                data-selected={contains(option)}
                aria-pressed={contains(option)}
                disabled={!contains(option) && !canAdd(option)}
                onClick={() => {
                  if (contains(option)) {
                    remove(selected.find(
                      item => item.toLowerCase() ===
                        option.toLowerCase()
                    )!);
                  } else {
                    add(option);
                  }
                }}
              >
                {contains(option)
                  ? <Check size={14} />
                  : <Plus size={14} />}
                {option}
              </button>
            ))}
          </div>

          {canAdd(query.trim()) &&
            !options.some(option =>
              option.toLowerCase() === query.trim().toLowerCase()
            ) && (
              <button
                type="button"
                className="brand-add"
                onClick={() => add(query.trim())}
              >
                <Plus size={16} />
                «{query.trim()}» qo‘shish
              </button>
            )}

          {!filtered.length && !canAdd(query.trim()) && (
            <small>Mos variant topilmadi.</small>
          )}
        </div>
      )}

      <small className="brand-selector-count">
        {selected.length} / {maxItems} ta tanlangan
      </small>
    </fieldset>
  );
}
