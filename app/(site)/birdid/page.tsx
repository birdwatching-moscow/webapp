import type { Metadata } from 'next'
import { PAGE_TITLES } from '@/lib/seo/pageTitles'
import { PAGE_DESCRIPTIONS } from '@/lib/seo/pageDescriptions'
import { PhotoCard } from '@/components/PhotoCard/PhotoCard'
import { BirdIdHeroInfo } from '@/components/birdid/BirdIdHeroInfo'
import { BirdIdHeading } from '@/components/birdid/BirdIdHeading'
import { BirdIdTextSection } from '@/components/birdid/BirdIdTextSection'
import { BirdIdPhotoRow } from '@/components/birdid/BirdIdPhotoRow'
import { BirdIdSchedule } from '@/components/birdid/BirdIdSchedule'
import { BirdIdPhotoRow2 } from '@/components/birdid/BirdIdPhotoRow2'
import { BirdIdTeam } from '@/components/birdid/BirdIdTeam'
import { BirdIdFaq } from '@/components/birdid/BirdIdFaq'
import { BirdIdPricing } from '@/components/birdid/BirdIdPricing'
import { BirdIdInterested } from '@/components/birdid/BirdIdInterested'
import { BirdIdVideos } from '@/components/birdid/BirdIdVideos'
import { CTABand } from '@/components/CTABand/CTABand'
import { PrivateHighlights, type PrivateHighlight } from '@/components/private/PrivateHighlights'
import { AlertBanner } from '@/components/AlertBanner/AlertBanner'
import { NoticeBanner } from '@/components/NoticeBanner/NoticeBanner'
import { getBirdIdPublic } from '@/lib/birdid'
import styles from './page.module.css'

export const metadata: Metadata = {
  title: PAGE_TITLES.birdid,
  description: PAGE_DESCRIPTIONS.birdid,
}

const ABOUT_HIGHLIGHTS: readonly PrivateHighlight[] = [
  {
    title: 'Продолжительность',
    description: 'Ожидаемая продолжительность курса: 181 час. Выезды по выходным с 4 апреля по 7 июня. Лекции и семинары по вечерам в будни',
  },
  {
    title: 'Что будем делать?',
    description: 'Посещаем различные местообитания птиц и учимся определять их в природе по внешнему виду и голосу',
  },
  {
    title: 'Сложность',
    description: 'Долгие пешие переходы, переезды на авто и общественном транспорте. Ночевки в разных условиях от гостевого домика до палатки',
  },
]

export default async function BirdIDPage() {
  const birdId = await getBirdIdPublic()

  return (
    <main className="container">
      {birdId && !birdId.registrationOpen && (
        <NoticeBanner
          title="Курс закончился, это страница с информацией о прошедшем курсе"
          text="Заполните форму и мы оповестим вас о начале нового потока."
          className={styles.closedNotice}
        />
      )}

      <PhotoCard
        src="/images/birdid/birdid-hero.webp"
        alt="Участники курса BirdID наблюдают за птицами"
        caption="Фото: Ольга Ерёменко, BirdId-2022"
        priority
      />

      {birdId ? (
        <BirdIdHeroInfo
          title={birdId.title}
          registrationOpen={birdId.registrationOpen}
          startsAt={birdId.startsAt}
          endsAt={birdId.endsAt}
          durationDays={birdId.durationDays}
          durationHours={birdId.durationHours}
          difficulty={birdId.difficulty}
        />
      ) : (
        <BirdIdHeading className={styles.heading} />
      )}

      <PrivateHighlights title="Коротко о курсе" highlights={ABOUT_HIGHLIGHTS} />

      <AlertBanner text="Вставать придётся в 5 утра, ходить по 10+ км! В выходные!" className={styles.alert} />

      <BirdIdTextSection
        title="Что такое курс BirdID и кому он подходит?"
        paragraphs={[
          'BirdID — это углублённый курс полевой идентификации птиц. Он подходит для тех, кто всерьёз увлёкся птицами и хочет развиваться в этом направлении. Ваш уровень не важен, будет интересно и новичкам, и продвинутым бёрдвотчерам, и даже специалистам-биологам. На курсе вы научитесь профессионально определять птиц по внешнему виду и голосу, проводить учёты и вносить данные в базы наблюдений. После курса вы сможете волонтёрить и даже работать в заповедниках и помогать учёным в экспедициях.',
          'Курс длится с середины апреля по середину июня и проходит по выходным. Занятия занимают целый день, а иногда и несколько дней. Вам придётся столкнуться со всеми сложностями интенсивной полевой работы: подъёмы в 5 утра, пешие походы больше 10 км и все превратности погоды — наши постоянные спутники. После курса вы сдаёте экзамены и получаете сертификат.',
        ]}
      />

      <BirdIdPhotoRow />

      <BirdIdTextSection
        title="Как проходит курс BirdID?"
        paragraphs={[
          <>BirdID — это полноценный университетский курс, разработанный{' '}<a href="https://birdid.no/feltkurs" target="_blank" rel="noopener noreferrer" className="text-link">норвежским университетом Nord</a>. В России наша команда проводит курс BirdID с 2017 года и уже выпустила семь потоков студентов.</>,
          'Цель курса — подготовка специалистов для участия в программах по учёту и мониторингу птиц и научных работах.',
          'Для записи на курс нужно пройти собеседование и вступительный тест онлайн. Его результаты ни на что не влияют, он нужен нам для определения вашего уровня и чтобы отследить динамику обучения. Для получения сертификата после окончания курса нужно сдать итоговый экзамен онлайн и полевой очный зачет.',
          'Занятия проходят в каждые выходные дни с 4 апреля по 7 июня в Москве, Подмосковье и его окрестностях — в парках, лесопарках, заказниках и заповедниках. В 2026 году планируется два больших выезда на три дня: в Окский заповедник и Смоленское Поозерье. Всего планируется провести 22 занятий, 4 семинара и 4 лекции. Длительность полевого занятия — около 5 часов в Москве и бесконечность на выездах. В зависимости от погодных условий длительность отдельного занятия может варьироваться.',
        ]}
      />

      {birdId && (birdId.schedule || birdId.seminars) && (
        <BirdIdSchedule schedule={birdId.schedule} seminars={birdId.seminars} />
      )}

      <BirdIdPhotoRow2 />

      {birdId && birdId.team.length > 0 && (
        <BirdIdTeam members={birdId.team} />
      )}

      <BirdIdFaq />

      {birdId && (birdId.ticketTypes.length > 0 || birdId.includedInPrice.length > 0 || birdId.notIncluded.length > 0) && (
        <BirdIdPricing
          ticketTypes={birdId.ticketTypes}
          includedInPrice={birdId.includedInPrice}
          notIncluded={birdId.notIncluded}
          registrationOpen={birdId.registrationOpen}
          registrationDeadline={birdId.registrationDeadline}
        />
      )}

      {birdId && (
        <BirdIdInterested title={birdId.title} registrationOpen={birdId.registrationOpen} />
      )}

      <CTABand
        title="Если у вас остались вопросы"
        description={<>Напишите нам на почту{' '}<a href="mailto:birdwatching@mail.ru" className="text-link">birdwatching@mail.ru</a></>}
        className={styles.contact}
      />

      <BirdIdVideos />
    </main>
  )
}
