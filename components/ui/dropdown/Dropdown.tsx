'use client';

import { useEffect, useRef, useState } from 'react';
import styles from './Dropdown.module.css';

export type DropdownOption = {
  label: string;
  value: number;
};

export type DropdownProps = {
  value:            number;
  onChange:         (value: number) => void;
  options:          DropdownOption[];
  disabled?:        boolean;
  label?:           string;
  className?:        string;
  triggerClassName?: string;
  listClassName?:    string;
};

export const Dropdown = ({ value, onChange, options, disabled, label, className, triggerClassName, listClassName }: DropdownProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef   = useRef<HTMLButtonElement>(null);
  const optionRefs   = useRef<(HTMLLIElement | null)[]>([]);

  const selected = options.find(o => o.value === value);
  const triggerLabel = selected?.label ?? '–';

  const open  = () => { if (!disabled) setIsOpen(true); };
  const close = () => setIsOpen(false);

  const handleTriggerClick = () => {
    if (disabled) return;
    setIsOpen(prev => !prev);
  };

  const handleOptionClick = (optValue: number) => {
    onChange(optValue);
    close();
  };

  const pickWithKeyboard = (optValue: number) => {
    handleOptionClick(optValue);
    triggerRef.current?.focus();
  };

  const focusOption = (index: number) => {
    const last = options.length - 1;
    optionRefs.current[Math.max(0, Math.min(last, index))]?.focus();
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const current = optionRefs.current.findIndex(el => el === document.activeElement);
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); focusOption(current + 1); break;
      case 'ArrowUp':   e.preventDefault(); focusOption(current - 1); break;
      case 'Home':      e.preventDefault(); focusOption(0); break;
      case 'End':       e.preventDefault(); focusOption(options.length - 1); break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (current >= 0) pickWithKeyboard(options[current].value);
        break;
      case 'Tab': close(); break;
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const selectedIndex = options.findIndex(o => o.value === value);
    optionRefs.current[Math.max(0, selectedIndex)]?.focus();
  // Only on opening: moving focus again on every value change would steal it.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        close();
        triggerRef.current?.focus();
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isOpen]);

  const triggerId = label ? `dropdown-trigger-${value}` : undefined;

  return (
    <div ref={containerRef} className={[styles.wrapper, className].filter(Boolean).join(' ')}>
      {label && triggerId && (
        <label htmlFor={triggerId} className={styles.label}>
          {label}
        </label>
      )}
      <button
        id={triggerId}
        ref={triggerRef}
        type="button"
        className={[styles.trigger, disabled ? styles.disabled : '', triggerClassName].filter(Boolean).join(' ')}
        onClick={handleTriggerClick}
        aria-haspopup="listbox"
        aria-expanded={isOpen ? 'true' : 'false'}
        aria-disabled={disabled ? 'true' : undefined}
      >
        <span className={styles.triggerLabel}>{triggerLabel}</span>
        <span className={[styles.chevron, isOpen ? styles.chevronOpen : ''].filter(Boolean).join(' ')} aria-hidden="true">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M6 9L12 15L18 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>

      {isOpen && (
        <ul role="listbox" className={[styles.list, listClassName].filter(Boolean).join(' ')} onKeyDown={handleListKeyDown}>
          {options.map((opt, index) => (
            <li
              key={opt.value}
              ref={el => { optionRefs.current[index] = el; }}
              tabIndex={-1}
              role="option"
              aria-selected={opt.value === value ? 'true' : 'false'}
              className={[styles.option, opt.value === value ? styles.optionSelected : ''].filter(Boolean).join(' ')}
              onClick={() => handleOptionClick(opt.value)}
            >
              {opt.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
