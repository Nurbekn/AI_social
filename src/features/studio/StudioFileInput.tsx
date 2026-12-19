import { useState, type ChangeEvent } from 'react';
import { CheckCircle2, Upload } from 'lucide-react';

interface StudioFileInputProps {
  label: string;
  name: string;
  accept: string;
  placeholder: string;
  multiple?: boolean;
  required?: boolean;
  disabled?: boolean;
  onFilesChange?: (files: File[]) => void;
}

export function StudioFileInput({
  label,
  name,
  accept,
  placeholder,
  multiple,
  required,
  disabled,
  onFilesChange,
}: StudioFileInputProps) {
  const [names, setNames] = useState<string[]>([]);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const list = Array.from(event.currentTarget.files ?? []);
    setNames(list.map((file) => file.name));
    onFilesChange?.(list);
  }

  const hasFiles = names.length > 0;
  const summary =
    names.length === 0
      ? placeholder
      : names.length === 1
        ? names[0]
        : `${names.length} ta fayl tanlandi · ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` +${names.length - 2}` : ''}`;

  return (
    <label className="studio-field">
      <span>{label}</span>
      <span
        className={`studio-file-drop${hasFiles ? ' studio-file-drop--selected' : ''}${disabled ? ' studio-file-drop--disabled' : ''}`}
      >
        <input
          className="studio-file-native"
          type="file"
          name={name}
          accept={accept}
          multiple={multiple}
          required={required}
          disabled={disabled}
          onChange={handleChange}
        />
        {hasFiles ? (
          <CheckCircle2 size={16} className="studio-file-icon" aria-hidden="true" />
        ) : (
          <Upload size={16} className="studio-file-icon" aria-hidden="true" />
        )}
        <span className="studio-file-name" title={names.join(', ') || placeholder}>
          {summary}
        </span>
      </span>
    </label>
  );
}
