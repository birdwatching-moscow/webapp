export const CHECKOUT_LABELS = {
  return: {
    processing: 'Обрабатываем платёж...',
    success: 'Оплата прошла успешно!',
    failed: 'Оплата не прошла',
    missingOrder: 'Не указан номер заказа',
    networkError: 'Не удалось проверить статус заказа',
    backHome: 'На главную',
  },

  form: {
    noTickets: 'Выберите хотя бы один билет!',
    capacityExceeded: 'К сожалению, места закончились.',
    walkNotFound: 'Эта прогулка недоступна для покупки.',
    walkUnavailable: 'Продажа билетов на эту прогулку закрыта.',
    createOrderFailed: 'Не удалось создать заказ. Попробуйте позже.',
    networkError: 'Ошибка соединения. Попробуйте ещё раз.',
    redirecting: 'Перенаправление…',
    buy: 'Купить',
  },

  widget: {
    reopen: 'Открыть окно оплаты',
    hint: 'Окно оплаты Robokassa откроется поверх страницы. Если вы его закрыли, откройте снова.',
    stubFrameTitle: 'Тестовая оплата заказа',
  },

  devStub: {
    title: 'Тестовая страница оплаты Robokassa',
    description: 'Эта страница доступна только в режиме ROBOKASSA_MODE=stub.',
    pay: 'Оплатить',
    cancel: 'Отменить',
    processing: 'Обрабатываем...',
    result: 'Готово. Окно оплаты покажет результат через несколько секунд.',
    error: 'Не удалось отправить уведомление',
  },
} as const
