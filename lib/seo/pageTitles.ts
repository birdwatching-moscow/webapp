import { buildPageTitle } from '@/utils/buildPageTitle'

/** <title> of every indexed static page: the search key first, at most 60 characters. */
export const PAGE_TITLES = {
  home: buildPageTitle('Бёрдвотчинг в Москве: прогулки и экспедиции за птицами'),
  walks: buildPageTitle('Прогулки за птицами в Москве'),
  expeditions: buildPageTitle('Экспедиции за птицами по России и миру'),
  birdid: buildPageTitle('BirdID — курс по определению птиц'),
  about: buildPageTitle('О проекте: бёрдвотчинг в Москве'),
  faq: buildPageTitle('Вопросы и ответы о бёрдвотчинге'),
  private: buildPageTitle('Частные прогулки и лекции о птицах'),
  privateParks: buildPageTitle('Прогулки с гидом в парках Москвы'),
  privateConsultations: buildPageTitle('Консультации орнитологов'),
  privateLectures: buildPageTitle('Лекции о птицах и бёрдвотчинге'),
  certificates: buildPageTitle('Подарочный сертификат на бёрдвотчинг'),
  book: buildPageTitle('Книга «В том дереве слева»'),
  media: buildPageTitle('Бёрдвотчинг в СМИ и материалы'),
  partners: buildPageTitle('Партнёры проекта'),
  oferta: buildPageTitle('Публичная оферта'),
} as const

export const WALK_FALLBACK_TITLE = 'Прогулка'
export const EXPEDITION_FALLBACK_TITLE = 'Экспедиция'
