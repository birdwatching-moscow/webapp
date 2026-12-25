// birdid-application-form: one valid application and the question labels from the Google Form.

export const VALID_BIRDID_APPLICATION = {
  email:          'anna@example.com',
  name:           'Анна Иванова',
  latinName:      'Anna Ivanova',
  birthDate:      '1990-05-17',
  phone:          '+7 (999) 123-45-67',
  education:      'Высшее, МГУ, биофак',
  profession:     'Инженер',
  city:           'Москва',
  motivation:     'Хочу научиться определять птиц по голосу',
  birdExperience: 'Два года хожу на прогулки в парки',
  car:            'LICENSE',
  accommodation:  ['TENT', 'HOTEL'],
  binoculars:     'YES',
  homework:       'YES',
  source:         'От друзей',
  readiness:      'Да, уверена',
  about:          'Люблю походы',
} as const

export const VALID_BIRDID_BODY = { type: 'BIRDID', ...VALID_BIRDID_APPLICATION } as const

/** Questions with a text-like control, in form order: label → field. */
export const BIRDID_TEXT_QUESTIONS = [
  ['Имейл адреса', 'email'],
  ['ФИО', 'name'],
  ['Имя и фамилия латиницей', 'latinName'],
  ['Дата рождения', 'birthDate'],
  ['Мобильный телефон', 'phone'],
  ['Образование', 'education'],
  ['Профессия', 'profession'],
  ['Текущее место жительства (город)', 'city'],
  ['Почему вы решили принять участие в тренинге? Опишите ваши интересы и ожидания.', 'motivation'],
  ['Каков ваш опыт в отношении птиц? Например, бердвотчинг, фотография птиц, подкармливание птиц, волонтерство на биостанциях, участие в экспедициях и т.д. Ничего страшного, если такого опыта нет.', 'birdExperience'],
  ['Откуда вы узнали о курсе BirdID?', 'source'],
  ['И последний вопрос: осознаёте ли вы, что придётся вставать в 4-5 утра, ходить по 10-15 км и проводить за этим занятием большую часть выходных? Вы точно уверены в своих силах?', 'readiness'],
  ['Если Вам хочется что-то ещё нам рассказать о себе, пишите сюда:', 'about'],
] as const

export const CAR_QUESTION          = 'Есть ли у вас машина, которую вы готовы использовать для логистики во время курса?'
export const ACCOMMODATION_QUESTION = 'Какие варианты проживания вас устроят?'
export const BINOCULARS_QUESTION   = 'Есть ли у вас подходящий бинокль? Обычно для бердвотчинга используют бинокли 8х40.'
export const HOMEWORK_QUESTION     = 'Готовы ли вы тратить хотя бы 30 минут на выполнение домашнего задания?'

export const BIRDID_CHOICE_QUESTIONS = [CAR_QUESTION, ACCOMMODATION_QUESTION, BINOCULARS_QUESTION, HOMEWORK_QUESTION] as const
