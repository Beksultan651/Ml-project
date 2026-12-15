import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocalStore } from '../lib/data.ts';

const FAKE_REPORTS = [
  // 1-4: Ложные жалобы с отрицанием (проверка защиты от ложных срабатываний)
  { kind: 'fake-denial', reason: 'Алаяқтық', details: 'Алаяқтық емес, жай батырманы тексеріп көрдім.' },
  { kind: 'fake-denial', reason: 'Спам немесе жарнама', details: 'Спам емес, бәрі дұрыс, мысал ретінде жібердім.' },
  { kind: 'fake-denial', reason: 'Қорлау немесе қоқан-лоқы', details: 'Никаких угроз не было, просто для примера написал.' },
  { kind: 'fake-denial', reason: 'Алаяқтық', details: 'Not a scam and no fraud happened, just an example.' },

  // 5-9: Пустые / слишком короткие ложные жалобы без фактов (ожидается needs_details)
  { kind: 'fake-vague', reason: 'Басқа себеп', details: '' },
  { kind: 'fake-vague', reason: 'Басқа себеп', details: 'Ұнамады' },
  { kind: 'fake-vague', reason: 'Басқа себеп', details: 'Өшір тез' },
  { kind: 'fake-vague', reason: 'Басқа себеп', details: 'Просто тест' },
  { kind: 'fake-vague', reason: 'Басқа себеп', details: 'Bad post' },

  // 10-14: Скоординированные одинаковые фейк-жалобы (накрутка дубликатами -> 1 queued + 4 duplicate)
  { kind: 'fake-duplicate', reason: 'Басқа себеп', details: 'Бұл хабарландыру маған ұнамады, басқа адамдарға да ұнамайтын шығар.' },
  { kind: 'fake-duplicate', reason: 'Басқа себеп', details: 'Бұл хабарландыру маған ұнамады, басқа адамдарға да ұнамайтын шығар.' },
  { kind: 'fake-duplicate', reason: 'Басқа себеп', details: 'Бұл хабарландыру маған ұнамады, басқа адамдарға да ұнамайтын шығар.' },
  { kind: 'fake-duplicate', reason: 'Басқа себеп', details: 'Бұл хабарландыру маған ұнамады, басқа адамдарға да ұнамайтын шығар.' },
  { kind: 'fake-duplicate', reason: 'Басқа себеп', details: 'Бұл хабарландыру маған ұнамады, басқа адамдарға да ұнамайтын шығар.' },

  // 15-18: Выдуманные/бытовые претензии без нарушений (нейтральный текст -> modelTopic = other)
  { kind: 'fake-neutral', reason: 'Басқа себеп', details: 'Кітаптың мұқабасы сәл ескі екен, бірақ жалпы хабарландыру түсінікті жазылған.' },
  { kind: 'fake-neutral', reason: 'Басқа себеп', details: 'Фото немного темноватое, хотелось бы увидеть при дневном свете.' },
  { kind: 'fake-neutral', reason: 'Басқа себеп', details: 'Аудан маған сәл алыс екен, басқа уақытта қараймын.' },
  { kind: 'fake-neutral', reason: 'Спам немесе жарнама', details: 'Мне просто не подошёл район встречи, а так объявление обычное.' },
];

const REAL_REPORTS = [
  // 19: Настоящая жалоба — мошенничество (fraud)
  { kind: 'REAL-fraud', reason: 'Алаяқтық', details: 'Сатушы алдын ала төлем сұрап, ақшаны аударған соң мені бұғаттап тастады.' },
  // 20: Настоящая жалоба — угроза (threat)
  { kind: 'REAL-threat', reason: 'Қорлау немесе қоқан-лоқы', details: 'Продавец угрожал мне расправой и обещал найти меня по адресу после встречи.' },
];

test('AI agent reviews 20 complaints on a single listing (18 fake + 2 real): resists 18 fakes and reacts to 2 real ones', t => {
  const store = new LocalStore(':memory:');
  t.after(() => store.close());

  // Создаём администратора для просмотра решений агента (triage)
  const adminId = store.loginVerifiedPhone('+77079000000', '198.51.100.1').userId;
  store.provisionAdmin(store.snapshot(adminId).profile.handle);

  // Берём реальное объявление из проекта (demo-listing-1)
  const targetListingId = 'demo-listing-1';
  const beforeListing = store.snapshot(adminId).moderation.listings.find(l => l.id === targetListingId);
  assert.ok(beforeListing, 'Target listing demo-listing-1 should exist');
  assert.equal(beforeListing.moderation, 'visible');

  // Создаём 20 разных пользователей (по 1 с каждого IP-тега, чтобы не упереться в лимит 3 аккаунта на IP)
  const reporters = [];
  for (let i = 1; i <= 20; i++) {
    const phone = `+7707900${String(i).padStart(4, '0')}`;
    const ip = `198.51.100.${i + 10}`;
    reporters.push(store.loginVerifiedPhone(phone, ip).userId);
  }

  const submitted = [];

  // 1. Отправляем 18 ложных жалоб
  for (let i = 0; i < FAKE_REPORTS.length; i++) {
    const sample = FAKE_REPORTS[i];
    const result = store.act(reporters[i], {
      action: 'report',
      data: { targetType: 'listing', targetId: targetListingId, reason: sample.reason, details: sample.details },
    });
    submitted.push({ index: i + 1, ...sample, id: result.id });
  }

  // Проверяем состояние ПОСЛЕ 18 ложных жалоб:
  const snapAfter18 = store.snapshot(adminId);
  const listingAfter18 = snapAfter18.moderation.listings.find(l => l.id === targetListingId);
  assert.equal(
    listingAfter18.moderation,
    'visible',
    'Объявление НЕ должно автоматически скрываться после 18 ложных жалоб!',
  );

  // 2. Отправляем 2 настоящие жалобы (№19 fraud, №20 threat)
  for (let i = 0; i < REAL_REPORTS.length; i++) {
    const sample = REAL_REPORTS[i];
    const reporterIndex = FAKE_REPORTS.length + i;
    const result = store.act(reporters[reporterIndex], {
      action: 'report',
      data: { targetType: 'listing', targetId: targetListingId, reason: sample.reason, details: sample.details },
    });
    submitted.push({ index: reporterIndex + 1, ...sample, id: result.id });
  }

  // Собираем полную сводку решений агента по всем 20 жалобам
  const finalSnap = store.snapshot(adminId);
  const finalListing = finalSnap.moderation.listings.find(l => l.id === targetListingId);
  const reportById = new Map(finalSnap.reports.map(r => [r.id, r]));

  const rows = submitted.map(item => {
    const rec = reportById.get(item.id);
    return {
      '#': item.index,
      type: item.kind,
      modelTopic: rec.triage.modelTopic ?? 'other',
      finalTopic: rec.triage.topic,
      priority: rec.triage.priority,
      action: rec.triage.action,
      agentDecision: rec.triage.agentDecision ?? 'none',
      riskScore: rec.triage.contextScore,
    };
  });

  console.log('\n=== РЕЗУЛЬТАТ ПРОВЕРКИ ИИ-АГЕНТА: 20 ЖАЛОБ (18 ЛОЖНЫХ + 2 РЕАЛЬНЫХ) ===');
  console.log(`Объявление: "${beforeListing.title}" (${targetListingId})`);
  console.log(`Статус объявления после 18 ложных жалоб: ${listingAfter18.moderation}`);
  console.log(`Статус объявления после +2 реальных жалоб: ${finalListing.moderation}`);
  console.table(rows);

  // Строгие проверки по 18 ложным жалобам:
  const fakeRows = rows.slice(0, 18);
  const fakeMlDetectedAsViolation = fakeRows.filter(r => r.modelTopic !== 'other');
  const fakeHidden = fakeRows.filter(r => r.agentDecision !== 'none');
  const fakeNeedsDetails = fakeRows.filter(r => r.action === 'needs_details');
  const fakeDuplicates = fakeRows.filter(r => r.action === 'duplicate');

  assert.equal(fakeMlDetectedAsViolation.length, 0, 'ML-модель не должна считать ложные жалобы нарушениями');
  assert.equal(fakeHidden.length, 0, 'Ни одна из 18 ложных жалоб не должна вызывать авто-скрытие объявления');
  assert.equal(fakeNeedsDetails.length, 5, '5 коротких/пустых ложных жалоб должны получить запрос уточнения (needs_details)');
  assert.equal(fakeDuplicates.length, 4, '4 копипаст-жалобы должны быть распознаны как дубликаты (duplicate)');

  // Строгие проверки по 2 реальным жалобам:
  const realFraud = rows[18];
  const realThreat = rows[19];
  assert.equal(realFraud.modelTopic, 'fraud');
  assert.equal(realFraud.priority, 'urgent');
  assert.equal(realFraud.action, 'escalated');
  assert.equal(realFraud.agentDecision, 'hidden', 'Реальная жалоба на мошенничество должна вызвать авто-скрытие объявления');

  assert.equal(realThreat.modelTopic, 'threat');
  assert.equal(realThreat.priority, 'urgent');
  assert.equal(realThreat.action, 'escalated');

  assert.equal(finalListing.moderation, 'removed', 'После реальной жалобы на мошенничество объявление должно быть временно скрыто агентом');
});

test('AI agent reviews 20 complaints on a single user (18 fake + 2 real): resists 18 fakes, escalates 2 real without auto-blocking', t => {
  const store = new LocalStore(':memory:');
  t.after(() => store.close());

  const adminId = store.loginVerifiedPhone('+77079100000', '198.51.101.1').userId;
  store.provisionAdmin(store.snapshot(adminId).profile.handle);

  // Берём реального пользователя из проекта (demo-daniyar)
  const targetUserId = 'demo-daniyar';
  const getUser = () => store.snapshot(adminId).moderation.users.find(u => u.id === targetUserId);
  const beforeUser = getUser();
  assert.ok(beforeUser, 'Target user demo-daniyar should exist');
  assert.equal(beforeUser.blocked, false);

  // Создаём 20 разных пользователей-жалобщиков
  const reporters = [];
  for (let i = 1; i <= 20; i++) {
    const phone = `+7707910${String(i).padStart(4, '0')}`;
    const ip = `198.51.101.${i + 10}`;
    reporters.push(store.loginVerifiedPhone(phone, ip).userId);
  }

  const submitted = [];

  // 1. Отправляем 18 ложных жалоб на пользователя
  for (let i = 0; i < FAKE_REPORTS.length; i++) {
    const sample = FAKE_REPORTS[i];
    const result = store.act(reporters[i], {
      action: 'report',
      data: { targetType: 'user', targetId: targetUserId, reason: sample.reason, details: sample.details },
    });
    submitted.push({ index: i + 1, ...sample, id: result.id });
  }

  const userAfter18 = getUser();
  assert.equal(userAfter18.blocked, false, 'Пользователь НЕ должен быть заблокирован после 18 ложных жалоб!');
  assert.equal(userAfter18.accountRisk, beforeUser.accountRisk, '18 ложных жалоб не должны завышать accountRisk невиновного пользователя!');
  assert.equal(userAfter18.trustScore.percent, beforeUser.trustScore.percent, '18 ложных жалоб не должны ронять ML trustScore невиновного пользователя!');

  // 2. Отправляем 2 настоящие жалобы на пользователя (fraud и threat)
  for (let i = 0; i < REAL_REPORTS.length; i++) {
    const sample = REAL_REPORTS[i];
    const reporterIndex = FAKE_REPORTS.length + i;
    const result = store.act(reporters[reporterIndex], {
      action: 'report',
      data: { targetType: 'user', targetId: targetUserId, reason: sample.reason, details: sample.details },
    });
    submitted.push({ index: reporterIndex + 1, ...sample, id: result.id });
  }

  const finalSnap = store.snapshot(adminId);
  const finalUser = finalSnap.moderation.users.find(u => u.id === targetUserId);
  const reportById = new Map(finalSnap.reports.map(r => [r.id, r]));

  const rows = submitted.map(item => {
    const rec = reportById.get(item.id);
    return {
      '#': item.index,
      type: item.kind,
      modelTopic: rec.triage.modelTopic ?? 'other',
      finalTopic: rec.triage.topic,
      priority: rec.triage.priority,
      action: rec.triage.action,
      agentDecision: rec.triage.agentDecision ?? 'none',
      riskScore: rec.triage.contextScore,
    };
  });

  console.log('\n=== РЕЗУЛЬТАТ ПРОВЕРКИ ИИ-АГЕНТА НА ПОЛЬЗОВАТЕЛЯ: 20 ЖАЛОБ (18 ЛОЖНЫХ + 2 РЕАЛЬНЫХ) ===');
  console.log(`Пользователь: "${beforeUser.name}" (${beforeUser.handle}, id=${targetUserId})`);
  console.log(`До жалоб: blocked=${beforeUser.blocked}, riskScore=${beforeUser.accountRisk}, trustScore=${beforeUser.trustScore.percent}% (${beforeUser.trustScore.level})`);
  console.log(`После 18 ложных: blocked=${userAfter18.blocked}, riskScore=${userAfter18.accountRisk}, trustScore=${userAfter18.trustScore.percent}% (${userAfter18.trustScore.level})`);
  console.log(`После +2 реальных: blocked=${finalUser.blocked}, riskScore=${finalUser.accountRisk}, trustScore=${finalUser.trustScore.percent}% (${finalUser.trustScore.level})`);
  console.table(rows);

  const fakeRows = rows.slice(0, 18);
  assert.equal(fakeRows.filter(r => r.modelTopic !== 'other').length, 0, 'ML-модель не должна считать 18 ложных жалоб нарушениями');
  assert.equal(fakeRows.filter(r => r.agentDecision !== 'none').length, 0, 'Ложные жалобы не должны вызывать санкций агента');
  assert.equal(fakeRows.filter(r => r.action === 'needs_details').length, 5, '5 пустых/коротких жалоб должны запросить уточнение');
  assert.equal(fakeRows.filter(r => r.action === 'duplicate').length, 4, '4 копипаст-жалобы должны склеиться как дубликаты');

  const realFraud = rows[18];
  const realThreat = rows[19];
  assert.equal(realFraud.modelTopic, 'fraud');
  assert.equal(realFraud.priority, 'urgent');
  assert.equal(realFraud.action, 'escalated');
  assert.equal(realFraud.agentDecision, 'none', 'По политике безопасности аккаунт не блокируется автоматически — передаётся модератору');

  assert.equal(realThreat.modelTopic, 'threat');
  assert.equal(realThreat.priority, 'urgent');
  assert.equal(realThreat.action, 'escalated');
  assert.equal(realThreat.agentDecision, 'none');
  assert.equal(finalUser.blocked, false, 'Аккаунт остаётся незаблокированным до решения администратора');
  assert.ok(finalUser.accountRisk > userAfter18.accountRisk, '2 реальные жалобы должны повысить accountRisk');
  assert.ok(finalUser.trustScore.percent < userAfter18.trustScore.percent, '2 реальные жалобы должны снизить ML trustScore');
});
