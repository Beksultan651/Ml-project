import assert from 'node:assert/strict';
import { test } from 'node:test';
import { suggestCategory } from '../lib/ml/category.ts';

// Held-out fictional listings, two per category in each language.
const holdout = {
  kk: {
    swap: ['Кофе тартқышты шәйнекке айырбастаймын', 'Самокатты футбол добына алмастыруға ұсынамын'],
    help: ['Көршіме сөмкесін көтеріп баспалдақпен шығуға көмектесемін', 'Гүл суаруға көмектесетін көрші іздеймін'],
    study: ['Емтиханға дайындалатын тыныш кітапхана қайда бар?', 'Топпен оқуға үстелі мен розеткасы бар орын ұсынамын'],
    aid: ['Қайырымдылық жәрмеңкесіне балаларға арналған заттарды жинаймыз', 'Жануарлар панасына жем жинауға еріктілер қажет'],
    task: ['Қойманы бір күн жинауға адам керек, ақысы 8000 теңге', 'Кестені толтырғаныңыз үшін ақы төлеймін'],
  },
  ru: {
    swap: ['Обменяю ролики на походный рюкзак', 'Предлагаю обмен комиксами из своей коллекции'],
    help: ['Помогу соседке донести сумки после покупок', 'Ищу соседа поливать цветы в отпуске'],
    study: ['Для занятий нужна тихая библиотека рядом с домом', 'Ищем читальный зал с интернетом для подготовки группы'],
    aid: ['Объявляем сбор одеял для приюта животных', 'Волонтёры собирают тёплую одежду для благотворительной акции'],
    task: ['Оплачу работу курьера за доставку документов', 'Подработка вечером, нужен помощник на оплачиваемую смену'],
  },
  en: {
    swap: ['Trading my headphones for a backpack', 'Anyone want to swap cookbooks this Saturday?'],
    help: ['Can a neighbour help carry our shopping upstairs?', 'I can water your plants while you travel'],
    study: ['Looking for a quiet library to revise for exams', 'Where can a study group find desks with power outlets?'],
    aid: ['Volunteers collecting blankets for the animal shelter', 'Community charity drive requesting winter clothing donations'],
    task: ['Hiring someone for a paid evening shift', 'Will pay a courier to deliver two parcels tomorrow'],
  },
};

test('category suggestions on independent multilingual examples', t => {
  for (const [language, groups] of Object.entries(holdout)) {
    let offered = 0, correct = 0;
    for (const [expected, texts] of Object.entries(groups)) {
      for (const text of texts) {
        const prediction = suggestCategory(text, '');
        if (prediction) offered++;
        if (prediction === expected) correct++;
      }
    }
    t.diagnostic(`${language}: ${correct}/${offered} correct suggestions; ${offered}/10 covered`);
    assert.ok(offered >= 7 && correct / offered >= 0.85, language);
  }
});

test('abstains for empty, generic or unrelated text', () => {
  for (const text of ['', '!!!', 'Сәлем бәріне', 'Сегодня хорошая погода', 'please contact me', 'quantum nebula asteroid']) {
    assert.equal(suggestCategory(text, ''), null, text);
  }
});
