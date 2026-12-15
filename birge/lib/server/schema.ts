import type { DatabaseSync } from 'node:sqlite';
import type { Category } from '../types.ts';
import { syncFeatureUsageFromActivity } from './feature-usage.ts';

export function migrateDatabase(db: DatabaseSync): void {
  const version = Number((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version);
  if (version > 17) throw new Error('Unsupported Birge database version; refusing to change existing data.');
  if (version < 1) {
    db.exec(`
      CREATE TABLE users (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, handle TEXT NOT NULL COLLATE NOCASE UNIQUE,
        city TEXT NOT NULL, bio TEXT NOT NULL, avatar TEXT NOT NULL DEFAULT '',
        is_demo INTEGER NOT NULL DEFAULT 0 CHECK(is_demo IN (0,1)), created_at TEXT NOT NULL
      );
      CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL);
      CREATE TABLE listings (
        id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        category TEXT NOT NULL CHECK(category IN ('swap','help','study','aid','task')),
        title TEXT NOT NULL, description TEXT NOT NULL, city TEXT NOT NULL, district TEXT NOT NULL,
        price INTEGER NOT NULL CHECK(price >= 0 AND price <= 10000000), image TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','completed')),
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL
      );
      CREATE INDEX listings_created ON listings(created_at DESC);
      CREATE TABLE favorites (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, PRIMARY KEY(user_id,listing_id));
      CREATE TABLE follows (follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, followed_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(follower_id,followed_id), CHECK(follower_id <> followed_id));
      CREATE TABLE conversations (id TEXT PRIMARY KEY, title TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('direct','group')), direct_key TEXT UNIQUE, updated_at TEXT NOT NULL);
      CREATE TABLE conversation_members (conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, PRIMARY KEY(conversation_id,user_id));
      CREATE TABLE messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE, sender_id TEXT NOT NULL REFERENCES users(id), body TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE INDEX messages_conversation ON messages(conversation_id,created_at);
      CREATE TABLE message_receipts (message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, read_at TEXT, PRIMARY KEY(message_id,user_id));
      CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, href TEXT NOT NULL, is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      CREATE INDEX notifications_user ON notifications(user_id,created_at DESC);
      PRAGMA user_version = 1;
    `);
    seedDatabase(db);
  }
  if (version < 2) db.exec(`
    ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin'));
    ALTER TABLE users ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN (0,1));
    ALTER TABLE users ADD COLUMN block_reason TEXT NOT NULL DEFAULT '';
    ALTER TABLE listings ADD COLUMN moderation TEXT NOT NULL DEFAULT 'visible' CHECK(moderation IN ('visible','removed'));
    ALTER TABLE listings ADD COLUMN moderation_reason TEXT NOT NULL DEFAULT '';
    CREATE TABLE reports (
      id TEXT PRIMARY KEY, target_type TEXT NOT NULL CHECK(target_type IN ('listing','user')),
      target_id TEXT NOT NULL, target_label TEXT NOT NULL, target_user_id TEXT NOT NULL,
      reporter_id TEXT NOT NULL REFERENCES users(id), reason TEXT NOT NULL, details TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved','dismissed')),
      resolution TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL,
      resolved_at TEXT NOT NULL DEFAULT '', reviewed_by TEXT NOT NULL DEFAULT ''
    );
    CREATE UNIQUE INDEX reports_open_target ON reports(reporter_id,target_type,target_id) WHERE status = 'open';
    CREATE INDEX reports_reporter_created ON reports(reporter_id,created_at DESC);
    CREATE INDEX reports_status_created ON reports(status,created_at DESC);
    CREATE TABLE moderation_events (
      id TEXT PRIMARY KEY, actor_id TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL,
      target_id TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX moderation_events_created ON moderation_events(created_at DESC);
    PRAGMA user_version = 2;
  `);
  if (version < 3) db.exec(`
    ALTER TABLE users ADD COLUMN phone TEXT;
    CREATE UNIQUE INDEX users_phone_unique ON users(phone) WHERE phone IS NOT NULL;
    PRAGMA user_version = 3;
  `);
  if (version < 4) db.exec(`
    CREATE TABLE credentials (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, password_hash TEXT NOT NULL, updated_at TEXT NOT NULL);
    ALTER TABLE sessions ADD COLUMN authenticated INTEGER NOT NULL DEFAULT 0 CHECK(authenticated IN (0,1));
    ALTER TABLE sessions ADD COLUMN expires_at TEXT NOT NULL DEFAULT '';
    UPDATE sessions SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '+30 days');
    CREATE INDEX sessions_user ON sessions(user_id);
    CREATE TABLE password_setup (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
    CREATE TABLE auth_attempts (bucket TEXT PRIMARY KEY, attempts INTEGER NOT NULL, started_at INTEGER NOT NULL);
    PRAGMA user_version = 4;
  `);
  if (version < 5) db.exec(`
    ALTER TABLE users ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1));
    PRAGMA user_version = 5;
  `);
  if (version < 6) db.exec(`
    ALTER TABLE users ADD COLUMN phone_verified_at TEXT;
    ALTER TABLE sessions ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0 CHECK(phone_verified IN (0,1));
    DELETE FROM sessions;
    DELETE FROM password_setup;
    CREATE TABLE signup_privacy_key (id INTEGER PRIMARY KEY CHECK(id=1), secret BLOB NOT NULL);
    INSERT INTO signup_privacy_key(id, secret) VALUES(1, randomblob(32));
    CREATE TABLE signup_sources (
      ip_tag TEXT PRIMARY KEY, denied_count INTEGER NOT NULL DEFAULT 0, last_seen TEXT NOT NULL
    );
    CREATE TABLE signup_accounts (
      user_id TEXT PRIMARY KEY REFERENCES users(id), ip_tag TEXT NOT NULL REFERENCES signup_sources(ip_tag)
    );
    CREATE INDEX signup_accounts_source ON signup_accounts(ip_tag);
    PRAGMA user_version = 6;
  `);
  if (version < 7) db.exec(`
    ALTER TABLE listings ADD COLUMN spam_reviewed_revision TEXT NOT NULL DEFAULT '';
    PRAGMA user_version = 7;
  `);
  if (version < 8) db.exec(`
    CREATE TABLE report_triage (
      report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
      topic TEXT NOT NULL CHECK(topic IN ('threat','fraud','spam','abuse','other')),
      priority TEXT NOT NULL CHECK(priority IN ('urgent','normal')),
      action TEXT NOT NULL CHECK(action IN ('escalated','queued','needs_details','duplicate')),
      related_id TEXT REFERENCES reports(id) ON DELETE SET NULL,
      clarification TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS reports_target_queue ON reports(target_type,target_id,status);
    PRAGMA user_version = 8;
  `);
  if (version < 9) db.exec(`
    CREATE TABLE account_activity (
      seq INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('page','action')), code TEXT NOT NULL, at TEXT NOT NULL
    );
    CREATE INDEX activity_user_kind ON account_activity(user_id,kind,seq DESC);
    CREATE INDEX activity_user_time ON account_activity(user_id,at DESC,seq DESC);
    INSERT INTO account_activity(user_id,kind,code,at)
      SELECT user_id,'action',code,at FROM (
        SELECT source.*, ROW_NUMBER() OVER(PARTITION BY user_id ORDER BY at DESC, code) AS n FROM (
          SELECT id AS user_id,'register' AS code,created_at AS at FROM users
          UNION ALL SELECT user_id,'login',created_at FROM sessions WHERE authenticated=1 AND phone_verified=1
          UNION ALL SELECT owner_id,'createListing',created_at FROM listings
          UNION ALL SELECT reporter_id,'report',created_at FROM reports
          UNION ALL SELECT actor_id,action,created_at FROM moderation_events WHERE action NOT IN ('provisionAdmin','bindPhone')
        ) source JOIN users u ON u.id=source.user_id WHERE u.is_demo=0 AND u.deleted=0
      ) WHERE n<=20 ORDER BY at,code DESC;
    PRAGMA user_version = 9;
  `);
  if (version < 10) db.exec(`
    CREATE TABLE IF NOT EXISTS usage_tracking (
      id INTEGER PRIMARY KEY CHECK(id=1), started_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO usage_tracking VALUES(1,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
    CREATE TABLE IF NOT EXISTS feature_usage_days (
      day TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      feature TEXT NOT NULL, visits INTEGER NOT NULL, actions INTEGER NOT NULL,
      PRIMARY KEY(day,user_id,feature)
    ) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS feature_feedback (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, feature TEXT NOT NULL,
      reason TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY(user_id,feature)
    ) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS feature_feedback_day ON feature_feedback(day);
    PRAGMA user_version = 10;
  `);
  if (version < 11) db.exec(`
    CREATE TABLE IF NOT EXISTS listing_analytics_tracking (
      id INTEGER PRIMARY KEY CHECK(id=1), started_at TEXT NOT NULL
    );
    INSERT OR IGNORE INTO listing_analytics_tracking VALUES(1,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
    CREATE TABLE IF NOT EXISTS listing_content_edits (
      seq INTEGER PRIMARY KEY, listing_id TEXT NOT NULL, editor TEXT NOT NULL CHECK(editor IN ('owner','admin')), at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS listing_edits_time ON listing_content_edits(at,listing_id);
    CREATE TABLE IF NOT EXISTS deleted_publications (
      listing_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS deleted_publications_time ON deleted_publications(created_at);
    CREATE TRIGGER IF NOT EXISTS retain_publication_count BEFORE DELETE ON listings
      WHEN EXISTS(SELECT 1 FROM users WHERE id=OLD.owner_id)
      BEGIN
        INSERT OR IGNORE INTO deleted_publications(listing_id,owner_id,created_at) VALUES(OLD.id,OLD.owner_id,OLD.created_at);
      END;
    CREATE INDEX IF NOT EXISTS listing_reports_time ON reports(created_at,target_id) WHERE target_type='listing';
    PRAGMA user_version = 11;
  `);
  if (version < 12) db.exec(`
    CREATE TABLE IF NOT EXISTS report_listing_categories (
      report_id TEXT PRIMARY KEY REFERENCES reports(id) ON DELETE CASCADE,
      category TEXT NOT NULL CHECK(category IN ('swap','help','study','aid','task'))
    ) WITHOUT ROWID;
    CREATE TRIGGER IF NOT EXISTS capture_report_listing_category AFTER INSERT ON reports
      WHEN NEW.target_type='listing'
      BEGIN
        INSERT INTO report_listing_categories(report_id,category)
          SELECT NEW.id,l.category FROM listings l WHERE l.id=NEW.target_id;
      END;
    PRAGMA user_version = 12;
  `);
  if (version < 13) {
    if (!db.prepare("SELECT 1 FROM pragma_table_info('report_triage') WHERE name='model_topic'").get()) {
      db.exec("ALTER TABLE report_triage ADD COLUMN model_topic TEXT CHECK(model_topic IN ('threat','fraud','spam','abuse','other'))");
    }
    db.exec('PRAGMA user_version = 13');
  }
  if (version < 14) {
    if (!db.prepare("SELECT 1 FROM pragma_table_info('report_triage') WHERE name='agent_decision'").get()) {
      db.exec("ALTER TABLE report_triage ADD COLUMN agent_decision TEXT NOT NULL DEFAULT 'none' CHECK(agent_decision IN ('none','hidden','blocked'))");
    }
    const userColumns = new Set((db.prepare("SELECT name FROM pragma_table_info('users')").all() as { name: string }[]).map(row => row.name));
    if (['name', 'handle', 'city', 'bio', 'avatar', 'role'].every(column => userColumns.has(column))) {
      db.exec(`INSERT OR IGNORE INTO users(id,name,handle,city,bio,avatar,is_demo,created_at,role)
        VALUES('birge-ai-agent','Birge AI ассистент','@birge_ai','Birge','Шағымдарды автоматты қарайтын жүйелік аккаунт.','',1,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'user')`);
    }
    db.exec('PRAGMA user_version = 14');
  }
  if (version < 15) {
    if (!db.prepare("SELECT 1 FROM pragma_table_info('report_triage') WHERE name='context_score'").get()) {
      db.exec("ALTER TABLE report_triage ADD COLUMN context_score INTEGER NOT NULL DEFAULT 0 CHECK(context_score >= 0)");
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('report_triage') WHERE name='context_summary'").get()) {
      db.exec("ALTER TABLE report_triage ADD COLUMN context_summary TEXT NOT NULL DEFAULT ''");
    }
    db.exec('PRAGMA user_version = 15');
  }
  if (version < 16) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS user_reviews (
        id TEXT PRIMARY KEY,
        target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind TEXT NOT NULL CHECK(kind IN ('positive','neutral','negative')),
        rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
        body TEXT NOT NULL,
        ml_sentiment TEXT NOT NULL CHECK(ml_sentiment IN ('positive','neutral','negative')),
        ml_score REAL NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        CHECK(target_user_id <> author_id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS user_reviews_author_target ON user_reviews(author_id, target_user_id);
      CREATE INDEX IF NOT EXISTS user_reviews_target_created ON user_reviews(target_user_id, updated_at DESC);
      PRAGMA user_version = 16;
    `);
  }
  if (version < 17) {
    syncFeatureUsageFromActivity(db);
    db.exec('PRAGMA user_version = 17');
  }
  db.exec(`CREATE TABLE IF NOT EXISTS developer_handovers (
    author_key TEXT PRIMARY KEY CHECK(length(author_key)=64),
    text TEXT NOT NULL CHECK(length(text)<=400),
    revision INTEGER NOT NULL CHECK(revision>0),
    updated_at TEXT NOT NULL
  )`);
}

function seedDatabase(db: DatabaseSync): void {
  const users = [
    ['demo-aya', 'Ая Сәрсен', '@aya_s', 'Астана', 'Кітап алмасуды және ауламыздағы игі істерді ұнатамын. Бұл — үлгі профиль.'],
    ['demo-daniyar', 'Данияр Әлім', '@daniyar_a', 'Алматы', 'Велосипед, жөндеу және көршілерге көмек. Бұл — үлгі профиль.'],
    ['demo-aigerim', 'Айгерім Нұр', '@aigerim_n', 'Шымкент', 'Студенттермен бірге оқуға және еріктілікке қызығамын. Бұл — үлгі профиль.'],
    ['demo-miras', 'Мирас Омар', '@miras_o', 'Қарағанды', 'Технологиялар мен шағын пайдалы тапсырмалар. Бұл — үлгі профиль.'],
    ['demo-saule', 'Сәуле Қанат', '@saule_k', 'Астана', 'Отбасыларға қажет заттарды бөлісемін. Бұл — үлгі профиль.'],
  ];
  const created = new Date().toISOString();
  const insertUser = db.prepare('INSERT INTO users (id,name,handle,city,bio,is_demo,created_at) VALUES (?,?,?,?,?,1,?)');
  for (const user of users) insertUser.run(...user, created);
  const listings: [string, Category, string, string, string, string, number][] = [
    ['demo-aya', 'swap', 'Қазақша кітаптарды алмастырамын', 'Оқып болған үш кітабымды жаңа қызықты кітаптарға алмастырғым келеді.', 'Астана', 'Есіл ауданы', 0],
    ['demo-daniyar', 'swap', 'Қалалық велосипед', 'Жақсы сақталған велосипедті беремін, тежегіші мен дөңгелектері тексерілген.', 'Алматы', 'Бостандық ауданы', 45000],
    ['demo-saule', 'help', 'Көршіге азық-түлік әкелуге көмек', 'Демалыс күні дүкенге бірге барып, ауыр сөмкелерді тасуға көмектесемін.', 'Астана', 'Сарыарқа ауданы', 0],
    ['demo-daniyar', 'help', 'Сөрені құрастыруға көмектесемін', 'Үйдегі шағын сөрені құрастырып беремін, қажетті құралдарым өзімде бар.', 'Алматы', 'Әуезов ауданы', 3000],
    ['demo-aigerim', 'study', 'Ағылшын тілін бірге үйренейік', 'Аптасына екі рет кітапханада кездесіп, ағылшын тілінде сөйлесуді жаттықтырайық.', 'Шымкент', 'Әл-Фараби ауданы', 0],
    ['demo-aya', 'study', 'Математикадан жеке сабақ', 'Мектеп бағдарламасындағы қиын тақырыптарды бірге талдап, есеп шығаруды үйренеміз.', 'Астана', 'Алматы ауданы', 2500],
    ['demo-saule', 'aid', 'Мектеп сөмкесін тегін беремін', 'Таза әрі жақсы сақталған мектеп сөмкесін қажет отбасына беремін.', 'Астана', 'Байқоңыр ауданы', 0],
    ['demo-aigerim', 'aid', 'Аула тазалығына бірге шығайық', 'Сенбі күні көршілермен бірге ауладағы қоқысты жинауға еріктілер іздейміз.', 'Шымкент', 'Қаратау ауданы', 0],
    ['demo-miras', 'task', 'Компьютерді баптап беремін', 'Компьютердегі бағдарламаларды реттеп, күнделікті жұмысқа қажетті баптауларды орнатамын.', 'Қарағанды', 'Қазыбек би ауданы', 5000],
    ['demo-miras', 'task', 'Шағын мәтінді теріп беремін', 'Қолжазба мәтінді қазақша немесе орысша ұқыпты теріп, файлға түсіремін.', 'Қарағанды', 'Әлихан Бөкейхан ауданы', 1500],
  ];
  const insertListing = db.prepare('INSERT INTO listings (id,owner_id,category,title,description,city,district,price,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
  listings.forEach((listing, index) => {
    const timestamp = new Date(Date.now() - (index + 1) * 3600_000).toISOString();
    insertListing.run(`demo-listing-${index + 1}`, ...listing, timestamp, timestamp);
  });
}
