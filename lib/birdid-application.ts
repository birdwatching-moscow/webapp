// BirdID application: questions, options and texts of the on-site form (taken from the
// Google Form «Запись в лист ожидания на курс BirdID 2027»). Pure: used by the API and the browser.

export const CAR_OPTIONS = [
  { value: 'YES',     label: 'Да' },
  { value: 'NO',      label: 'Нет' },
  { value: 'LICENSE', label: 'Есть права' },
] as const

export const YES_NO_OPTIONS = [
  { value: 'YES', label: 'Да' },
  { value: 'NO',  label: 'Нет' },
] as const

export const ACCOMMODATION_OPTIONS = [
  { value: 'HOTEL',               label: 'Гостиница' },
  { value: 'GUESTHOUSE',          label: 'Гостевой домик со всеми удобствами' },
  { value: 'GUESTHOUSE_OWN_GEAR', label: 'Гостевой домик, пенка и спальник свои' },
  { value: 'TENT',                label: 'Палатка' },
  { value: 'ANYTHING',            label: 'Я самый неприхотливый на свете человек' },
] as const

type OptionValue<T extends readonly { value: string }[]> = T[number]['value']

export type BirdIdCarAnswer = OptionValue<typeof CAR_OPTIONS>
export type BirdIdYesNoAnswer = OptionValue<typeof YES_NO_OPTIONS>
export type BirdIdAccommodation = OptionValue<typeof ACCOMMODATION_OPTIONS>

export const CAR_VALUES = CAR_OPTIONS.map(o => o.value) as [BirdIdCarAnswer, ...BirdIdCarAnswer[]]
export const YES_NO_VALUES = YES_NO_OPTIONS.map(o => o.value) as [BirdIdYesNoAnswer, ...BirdIdYesNoAnswer[]]
export const ACCOMMODATION_VALUES = ACCOMMODATION_OPTIONS.map(o => o.value) as [BirdIdAccommodation, ...BirdIdAccommodation[]]

/** One application, as validated by `birdIdRequestSchema` (without `type`/`_hp`). */
export type BirdIdApplication = {
  email: string
  name: string
  birthDate: string
  phone: string
  education: string
  profession: string
  city: string
  motivation: string
  birdExperience: string
  car: BirdIdCarAnswer
  accommodation: readonly BirdIdAccommodation[]
  binoculars: BirdIdYesNoAnswer
  homework: BirdIdYesNoAnswer
  source: string
  readiness: string
  about: string
}

export type BirdIdField = keyof BirdIdApplication

export type BirdIdControl = 'email' | 'text' | 'date' | 'tel' | 'textarea' | 'radio' | 'checkboxes'

export type BirdIdQuestion = {
  field: BirdIdField
  label: string
  control: BirdIdControl
  options?: readonly { value: string; label: string }[]
  autoComplete?: string
}

/** Every question, in form order. */
export const BIRDID_QUESTIONS: readonly BirdIdQuestion[] = [
  { field: 'email',          label: 'Имейл адреса', control: 'email', autoComplete: 'email' },
  { field: 'name',           label: 'ФИО', control: 'text', autoComplete: 'name' },
  { field: 'birthDate',      label: 'Дата рождения', control: 'date', autoComplete: 'bday' },
  { field: 'phone',          label: 'Мобильный телефон', control: 'tel', autoComplete: 'tel' },
  { field: 'education',      label: 'Образование', control: 'text' },
  { field: 'profession',     label: 'Профессия', control: 'text' },
  { field: 'city',           label: 'Текущее место жительства (город)', control: 'text', autoComplete: 'address-level2' },
  { field: 'motivation',     label: 'Почему вы решили принять участие в тренинге? Опишите ваши интересы и ожидания.', control: 'textarea' },
  { field: 'birdExperience', label: 'Каков ваш опыт в отношении птиц? Например, бердвотчинг, фотография птиц, подкармливание птиц, волонтерство на биостанциях, участие в экспедициях и т.д. Ничего страшного, если такого опыта нет.', control: 'textarea' },
  { field: 'car',            label: 'Есть ли у вас машина, которую вы готовы использовать для логистики во время курса?', control: 'radio', options: CAR_OPTIONS },
  { field: 'accommodation',  label: 'Какие варианты проживания вас устроят?', control: 'checkboxes', options: ACCOMMODATION_OPTIONS },
  { field: 'binoculars',     label: 'Есть ли у вас подходящий бинокль? Обычно для бердвотчинга используют бинокли 8х40.', control: 'radio', options: YES_NO_OPTIONS },
  { field: 'homework',       label: 'Готовы ли вы тратить хотя бы 30 минут на выполнение домашнего задания?', control: 'radio', options: YES_NO_OPTIONS },
  { field: 'source',         label: 'Откуда вы узнали о курсе BirdID?', control: 'text' },
  { field: 'readiness',      label: 'И последний вопрос: осознаёте ли вы, что придётся вставать в 4-5 утра, ходить по 10-15 км и проводить за этим занятием большую часть выходных? Вы точно уверены в своих силах?', control: 'textarea' },
  { field: 'about',          label: 'Если Вам хочется что-то ещё нам рассказать о себе, пишите сюда:', control: 'textarea' },
]

export const BIRDID_SHORT_ANSWER_MAX = 200
export const BIRDID_PHONE_MIN_DIGITS = 10
export const BIRDID_PHONE_MAX_DIGITS = 15
export const BIRDID_MIN_BIRTH_DATE   = '1900-01-01'

export const BIRDID_FORM_LABELS = {
  subtitle:        'Для того, чтобы подать заявку на обучение BirdID, заполните анкету.',
  required:        'Обязательный вопрос',
  phoneInvalid:    'Проверьте номер телефона',
  dateInvalid:     'Проверьте дату',
  dateTooEarly:    'Проверьте год рождения',
  dateNotPast:     'Укажите дату в прошлом',
  duplicateOption: 'Каждый вариант можно выбрать один раз',
  pickAtLeastOne:  'Выберите хотя бы один вариант',
  openEmailBody:   'Мы получили вашу анкету и напишем вам по этой почте, чтобы договориться о собеседовании.',
  waitlistEmailBody: 'Спасибо, что заполнили анкету! Когда откроется набор на следующий поток BirdID, мы с вами свяжемся по этой почте.',
  successOpen:     'Спасибо! Мы получили вашу анкету и напишем вам на почту, чтобы договориться о собеседовании.',
  successClosed:   'Спасибо! Мы добавили вас в лист ожидания и напишем, когда откроется запись на следующий поток.',
} as const

const WAITLIST_TITLE = 'Запись в лист ожидания на следующий поток BirdID'

/** Modal title and confirmation-email label: the course while registration is open, the waitlist otherwise. */
export const birdIdFormTitle = (registrationOpen: boolean, courseTitle: string): string =>
  registrationOpen ? `Запись на ${courseTitle}` : WAITLIST_TITLE

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/** «1990-05-17» → «17.05.1990». */
const formatBirthDate = (iso: string): string => {
  const match = ISO_DATE_PATTERN.exec(iso)
  return match ? `${match[3]}.${match[2]}.${match[1]}` : iso
}

const optionLabel = (options: readonly { value: string; label: string }[], value: string): string =>
  options.find(o => o.value === value)?.label ?? value

const answerText = (question: BirdIdQuestion, data: BirdIdApplication): string => {
  if (question.field === 'accommodation') {
    return ACCOMMODATION_OPTIONS
      .filter(o => data.accommodation.includes(o.value))
      .map(o => o.label)
      .join(', ')
  }
  const value = data[question.field] as string
  if (question.field === 'birthDate') return formatBirthDate(value)
  return question.options ? optionLabel(question.options, value) : value
}

/** The request message: «question\nanswer» for every question, in form order, blank line between. */
export const formatBirdIdMessage = (data: BirdIdApplication): string =>
  BIRDID_QUESTIONS.map(q => `${q.label}\n${answerText(q, data)}`).join('\n\n')
