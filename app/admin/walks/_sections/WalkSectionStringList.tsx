import styles from '../[id]/walk-edit.module.css'

interface Props {
  title: string
  items: string[]
  onChange: (items: string[]) => void
  disabled?: boolean
  required?: boolean
  placeholder?: string
}

export function WalkSectionStringList({
  title,
  items,
  onChange,
  disabled,
  required,
  placeholder,
}: Props) {
  function update(i: number, value: string) {
    const next = [...items]
    next[i] = value
    onChange(next)
  }
  function remove(i: number) {
    onChange(items.filter((_, j) => j !== i))
  }

  return (
    <section className={styles.section}>
      <h2 className={`${styles.sectionTitle}${required ? ` ${styles.required}` : ''}`}>{title}</h2>
      <div className={styles.galleryList}>
        {items.map((item, i) => (
          <div key={i} className={styles.galleryRow}>
            <input
              className={styles.input}
              value={item}
              onChange={e => update(i, e.target.value)}
              disabled={disabled}
              placeholder={placeholder}
            />
            <button
              type="button"
              className={styles.removeGalleryBtn}
              onClick={() => remove(i)}
              disabled={disabled}
              aria-label="Удалить пункт"
            >×</button>
          </div>
        ))}
      </div>
      {!disabled && (
        <button
          type="button"
          className={styles.addGuideBtn}
          onClick={() => onChange([...items, ''])}
        >+ Добавить пункт</button>
      )}
    </section>
  )
}
