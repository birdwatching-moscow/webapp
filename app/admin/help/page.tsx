import { auth } from '@/lib/auth'
import { FAQ, MANUAL_SECTIONS, PERMISSION_MATRIX, toViewerRole } from '@/lib/admin/manualContent'
import { ManualRoleCard } from '@/components/admin/manual/ManualRoleCard'
import { ManualToc } from '@/components/admin/manual/ManualToc'
import { ManualPermissionTable } from '@/components/admin/manual/ManualPermissionTable'
import { ManualSection } from '@/components/admin/manual/ManualSection'
import { ManualFaq } from '@/components/admin/manual/ManualFaq'
import styles from './page.module.css'

const PERMISSIONS = { id: 'permissions', title: 'Кратко: кто что может' }
const FAQ_BLOCK = { id: 'faq', title: 'Частые вопросы / Что делать, если…' }

const TOC_ITEMS = [
  PERMISSIONS,
  ...MANUAL_SECTIONS.map(({ id, title }) => ({ id, title })),
  FAQ_BLOCK,
]

export default async function AdminHelpPage() {
  const session = await auth()
  const viewerRole = toViewerRole(session?.user?.role)

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Инструкция для администратора</h1>
        <p className={styles.lead}>
          Что можно делать в админке, кто это может и что делать, если что-то не получается.
        </p>
      </header>

      <ManualRoleCard role={viewerRole} />

      <div className={styles.layout}>
        <aside className={styles.aside}>
          <ManualToc items={TOC_ITEMS} />
        </aside>

        <div className={styles.body}>
          <ManualPermissionTable
            id={PERMISSIONS.id}
            title={PERMISSIONS.title}
            rows={PERMISSION_MATRIX}
            viewerRole={viewerRole}
          />
          {MANUAL_SECTIONS.map(section => (
            <ManualSection key={section.id} section={section} />
          ))}
          <ManualFaq id={FAQ_BLOCK.id} title={FAQ_BLOCK.title} items={FAQ} />
        </div>
      </div>
    </div>
  )
}
