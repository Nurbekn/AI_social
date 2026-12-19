import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { CornerDownLeft, Search, SearchX } from "lucide-react";

import { useKeyboardShortcut } from "../../hooks/useKeyboardShortcut";
import { searchNavigation } from "../../lib/searchNavigation";

import "./common.css";

export function SearchDialog() {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const titleId = useId();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const results = searchNavigation(query);

  const openSearch = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) {
      inputRef.current?.focus();
      return;
    }
    setQuery("");
    setActiveIndex(0);
    dialog.showModal();
    inputRef.current?.focus();
  }, []);

  useKeyboardShortcut({ key: "k", modifier: true }, openSearch);

  function closeSearch() {
    dialogRef.current?.close();
  }

  function selectPage(path: string) {
    closeSearch();
    navigate(path);
  }

  useEffect(() => {
    if (!dialogRef.current?.open || !results.length) return;
    document.getElementById(`${listId}-option-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listId, results.length]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (!results.length) return;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((current) => (current + 1) % results.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((current) => (current - 1 + results.length) % results.length);
        break;
      case "Enter": {
        event.preventDefault();
        const selected = results[activeIndex];
        if (selected) selectPage(selected.path);
        break;
      }
    }
  }

  return (
    <>
      <button type="button" className="search-trigger" onClick={openSearch} aria-haspopup="dialog" title="Qidiruv (Ctrl + K)">
        <Search size={17} />
        <span>Qidirish...</span>
        <kbd>Ctrl K</kbd>
      </button>

      <dialog
        ref={dialogRef}
        className="search-dialog"
        aria-labelledby={titleId}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeSearch();
        }}
      >
        <div className="search-dialog-content">
          <h2 id={titleId} className="sr-only">Global qidiruv</h2>
          <div className="search-dialog-header">
            <Search size={21} />
            <input
              ref={inputRef}
              value={query}
              role="combobox"
              aria-label="Sahifalarni qidirish"
              aria-expanded={true}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={results.length ? `${listId}-option-${activeIndex}` : undefined}
              placeholder="Agent, video, trend, sozlama..."
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleKeyDown}
            />
            <button type="button" className="search-close" onClick={closeSearch} aria-label="Qidiruvni yopish">Esc</button>
          </div>

          <div className="search-results">
            <p className="search-results-label">{query ? "Qidiruv natijalari" : "Tezkor navigatsiya"}</p>
            <div id={listId} role="listbox">
              {results.map((item, index) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.path}
                    id={`${listId}-option-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    className={`search-result ${index === activeIndex ? "is-selected" : ""}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => selectPage(item.path)}
                  >
                    <Icon size={20} strokeWidth={1.8} />
                    <div className="search-result-info">
                      <strong>{item.label}</strong>
                      <span>{item.description}</span>
                    </div>
                    {index === activeIndex && <CornerDownLeft size={16} />}
                  </div>
                );
              })}
            </div>
            {!results.length && (
              <div className="search-empty" role="status">
                <SearchX size={32} />
                <strong>Natija topilmadi</strong>
                <span>Boshqa so‘z bilan qidirib ko‘ring.</span>
              </div>
            )}
          </div>
          <footer className="search-dialog-footer">
            <span>↑ ↓ Tanlash</span><span>↵ Ochish</span><span>Esc Yopish</span>
          </footer>
        </div>
      </dialog>
    </>
  );
}
