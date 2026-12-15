import type { FeatureId, FeedbackReason } from '../feature-usage';

export const usageFeatureLabels: Record<FeatureId, string> = {
  board: 'Хабарландыру тақтасы', publish: 'Хабарландыру жариялау', chats: 'Чаттар',
  people: 'Адамдарды табу', profile: 'Профиль',
};

export const usageReasonLabels: Record<FeedbackReason, string> = {
  helpful: 'Маған пайдалы', 'not-needed': 'Әзірге қажет болмады', 'hard-to-find': 'Бөлімді табу қиын',
  unclear: 'Қалай қолданатыным түсініксіз', technical: 'Техникалық ақау кездесті',
};

export const usageActionLabels: Record<FeatureId, string> = {
  board: 'Хабарландыруды таңдаулыға сақтау', publish: 'Хабарландыру немесе тапсырма жариялау',
  chats: 'Чат ашу немесе хабарлама жіберу', people: 'Қолданушыға жазылу', profile: 'Профиль өзгерісін сақтау',
};

export const usageMessages: Record<string, readonly [string, string]> = {
  'Бөлімдердің қолданылуы': ['Использование разделов', 'Feature usage'],
  'Хабарландыру тақтасы': ['Доска объявлений', 'Listings board'],
  'Хабарландыру жариялау': ['Публикация объявления', 'Publishing'],
  'Чаттар': ['Чаты', 'Chats'], 'Адамдарды табу': ['Поиск людей', 'Find people'], 'Профиль': ['Профиль', 'Profile'],
  'Маған пайдалы': ['Мне полезно', 'It is useful to me'],
  'Әзірге қажет болмады': ['Пока не понадобилось', 'I have not needed it yet'],
  'Бөлімді табу қиын': ['Раздел трудно найти', 'It is hard to find'],
  'Қалай қолданатыным түсініксіз': ['Непонятно, как пользоваться', 'I am unsure how to use it'],
  'Техникалық ақау кездесті': ['Возникла техническая проблема', 'I ran into a technical issue'],
  'Хабарландыруды таңдаулыға сақтау': ['Добавление объявления в избранное', 'Saving a listing to favourites'],
  'Хабарландыру немесе тапсырма жариялау': ['Публикация объявления или задания', 'Publishing a listing or task'],
  'Чат ашу немесе хабарлама жіберу': ['Создание чата или отправка сообщения', 'Starting a chat or sending a message'],
  'Хабарлама жіберу': ['Отправка сообщения', 'Sending a message'],
  'Қолданушыға жазылу': ['Подписка на пользователя', 'Following someone'],
  'Профиль өзгерісін сақтау': ['Сохранение изменений профиля', 'Saving profile changes'],
  'Есеп кезеңі': ['Период отчёта', 'Reporting period'],
  '{days} күн': ['{days} дней', '{days} days'],
  'Дерек жинау басталған уақыт': ['Начало сбора данных', 'Tracking started'],
  'Белсенді қолданушылар': ['Активные пользователи', 'Active users'],
  'Жалпы қолданушылар': ['Все пользователи', 'All users'],
  'Бөлімдерді қанша адам қолданды?': ['Сколько человек пользуется разделами?', 'How many people used each feature?'],
  'Жолақ бөлімді ашқан немесе негізгі әрекетін жасаған адамдардың барлық тіркелген қолданушылар ішіндегі үлесін көрсетеді.': ['Полоса показывает долю всех пользователей, включая демо-аккаунты, открывших раздел или выполнивших основное действие.', 'Each bar shows the share of all users, including demo accounts, who opened the feature or performed its key action.'],
  'Жолақ бөлімді ашқан немесе негізгі әрекетін жасаған адамдардың белсенді қолданушылар арасындағы үлесін көрсетеді.': ['Полоса показывает долю активных пользователей, которые открыли раздел или выполнили его основное действие.', 'Each bar shows the share of active users who opened the feature or performed its key action.'],
  'Осы кезеңде қарапайым қолданушылардың әрекеті әлі тіркелмеген.': ['В этом периоде пока нет активности обычных пользователей.', 'No activity from regular users has been recorded for this period yet.'],
  'Қарапайым қолданушылар әлі тіркелмеген.': ['Обычные пользователи пока не зарегистрированы.', 'No regular users are registered yet.'],
  'Ең көп адам қолданған бөлімдер — {names} ({n}).': ['Наибольший охват у разделов — {names} ({n}).', 'Highest reach — {names} ({n}).'],
  'Қолданылуы тіркелмеген бөлімдер — {names}.': ['За период не использовались разделы — {names}.', 'No usage was recorded for {names}.'],
  '{n} адам қолданды': ['Пользовались: {n}', 'People who used it: {n}'],
  'Бірнеше күн қолданғандар': ['Пользовались в разные дни', 'Used it on multiple days'],
  'Бөлімді қолданбаған белсенді адамдар': ['Активные пользователи, которые не использовали раздел', 'Active users who did not use the feature'],
  'Жалпы қолданушылар ішінде пайдаланбағандар': ['Не использовали раздел из числа всех пользователей', 'All users who did not use the feature'],
  'Негізгі әрекет': ['Основное действие', 'Key action'],
  'Бөлімді ашқан адамдар': ['Открыли раздел', 'People who opened the feature'],
  'Негізгі әрекетті жасаған адамдар': ['Выполнили основное действие', 'People who took the key action'],
  'Барлық ашылу саны': ['Всего открытий', 'Total opens'],
  'Орындалған негізгі әрекеттер': ['Всего основных действий', 'Total key actions'],
  'Бөлімді ашқан {visitors} адамның {idle} адамында осы кезеңде негізгі әрекет тіркелмеді.': ['Из открывших раздел ({visitors}) у {idle} за этот период не зафиксировано основного действия.', 'Of the {visitors} people who opened this feature, {idle} had no recorded key action during the period.'],
  'Қолданушылардың себептері': ['Причины по ответам пользователей', 'Reasons users gave'],
  'Пікір профильдегі сауалдан алынады. Әр қолданушының әр бөлімге соңғы жауабы есептеледі.': ['Отзывы поступают из опроса в профиле. Для каждого раздела учитывается последний ответ человека.', 'Feedback comes from the profile survey. Each person’s latest response per feature counts.'],
  'Осы кезеңге әзірге жауап жоқ.': ['За этот период ответов пока нет.', 'No responses for this period yet.'],
};
