export const CONTACT_FORM_LABELS = {
  rateLimitTitle: 'Нужно немного передохнуть',
  rateLimitText: (minutes: string) =>
    `Вы исчерпали лимит обращений на данный момент. Мы сможем принять ваш следующий запрос через ${minutes}.`,
  submittedTitle: 'Заявка отправлена',
  serverError: 'Не удалось отправить заявку. Попробуйте ещё раз.',
  messageRequired: 'Напишите сообщение, чтобы продолжить',
  consentRequired: 'Дайте согласие на обработку данных, чтобы продолжить',
  /** `count` is the limit with its plural form, e.g. «254 символа» */
  tooLong: (count: string) => `Максимум ${count}`,
  fallbackNote: 'Если мы не связались — напишите нам на birdwatching@mail.ru',
  fallbackEmail: 'birdwatching@mail.ru',
  /** Lead-in above the list of details the private forms ask for */
  privateDetailsLead: 'Расскажите в сообщении:',
  /** Confirmation email for the expedition waitlist: we write when places open up, not within 24 hours. */
  expeditionWaitlistEmailBody: 'Вы записаны в лист ожидания. Если появятся свободные места — мы с вами свяжемся по этой почте.',
  /** Footer of a waitlist confirmation email (expedition and BirdID). */
  waitlistEmailNote: 'Если появятся вопросы — напишите нам: birdwatching@mail.ru',
} as const

/**
 * What each form is about: the form's title under «Оставить заявку» and the line in the applicant's
 * email («Ваша заявка принята — Частная прогулка»). Naming the topic keeps «заявка» from repeating.
 * BirdID has its own titles (`birdIdFormTitle`).
 */
export const REQUEST_TOPIC_LABELS = {
  EXPEDITION:           'Экспедиция',
  CERTIFICATE:          'Сертификат',
  PRIVATE_WALK:         'Частная прогулка',
  PRIVATE_CONSULTATION: 'Частная консультация',
  PRIVATE_LECTURE:      'Частная лекция',
} as const
