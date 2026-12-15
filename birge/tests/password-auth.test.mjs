import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LocalStore } from '../lib/data.ts';

test('registerWithPassword and loginWithPassword authenticate without WhatsApp/Telegram codes', t => {
  const prevAdmin = process.env.BIRGE_ADMIN_PHONE;
  process.env.BIRGE_ADMIN_PHONE = '+77001112233';
  const store = new LocalStore(':memory:');
  t.after(() => {
    store.close();
    if (prevAdmin === undefined) delete process.env.BIRGE_ADMIN_PHONE;
    else process.env.BIRGE_ADMIN_PHONE = prevAdmin;
  });

  // 1. Register new regular user with phone + password
  const reg = store.registerWithPassword('+7 700 222 33 44', 'secret123', '192.0.2.10', 'Айдана');
  assert.ok(store.authSession(reg.token));
  assert.equal(store.snapshot(reg.userId).profile.name, 'Айдана');

  // 2. Duplicate registration fails with 409
  assert.throws(
    () => store.registerWithPassword('87002223344', 'another123', '192.0.2.10'),
    { status: 409 }
  );

  // 3. Wrong password fails with 401; correct password succeeds
  assert.throws(
    () => store.loginWithPassword('+77002223344', 'wrongpass', '192.0.2.10'),
    { status: 401 }
  );
  const loggedIn = store.loginWithPassword('87002223344', 'secret123', '192.0.2.10');
  assert.equal(loggedIn.userId, reg.userId);
  assert.ok(store.authSession(loggedIn.token));

  // 4. Too-short password rejected
  assert.throws(
    () => store.registerWithPassword('+77003334455', '12345', '192.0.2.10'),
    { status: 400 }
  );

  // 5. Change password works and invalidates old password
  store.changePassword(reg.userId, 'secret123', 'newpass999');
  assert.throws(
    () => store.loginWithPassword('+77002223344', 'secret123', '192.0.2.10'),
    { status: 401 }
  );
  assert.ok(store.loginWithPassword('+77002223344', 'newpass999', '192.0.2.10').token);

  // 6. Legacy passwordless OTP user (including primary admin) can set password on first password login
  const legacyAdmin = store.loginVerifiedPhone('+77001112233', '192.0.2.11');
  store.logout(legacyAdmin.token);
  const firstPwLogin = store.loginWithPassword('+77001112233', 'admin2026', '192.0.2.11');
  assert.equal(firstPwLogin.userId, legacyAdmin.userId);
  assert.equal(store.analyticsOwner(firstPwLogin.token), true);
  assert.throws(
    () => store.loginWithPassword('+77001112233', 'wrongadmin', '192.0.2.11'),
    { status: 401 }
  );
  assert.ok(store.loginWithPassword('+77001112233', 'admin2026', '192.0.2.11').token);
});
