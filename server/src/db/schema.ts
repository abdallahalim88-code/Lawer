import type { DatabaseSync } from 'node:sqlite';

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL DEFAULT '',
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK (role IN ('admin', 'lawyer', 'archivist', 'maintenance')),
      specialty TEXT NOT NULL DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      allow_mobile_access INTEGER NOT NULL DEFAULT 1,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      permissions_json TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS office_settings (
      id TEXT PRIMARY KEY,
      office_name TEXT NOT NULL,
      counselor_name TEXT NOT NULL,
      subtitle TEXT NOT NULL DEFAULT '',
      logo_data_url TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      license_key TEXT NOT NULL DEFAULT '',
      theme_id TEXT NOT NULL DEFAULT 'classic-navy',
      is_configured INTEGER NOT NULL DEFAULT 0,
      mobile_access_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      session_id TEXT NOT NULL DEFAULT '',
      user_id TEXT NOT NULL,
      device_type TEXT NOT NULL DEFAULT 'desktop',
      device_id TEXT NOT NULL DEFAULT '',
      device_label TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL DEFAULT '',
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS file_counters (
      entity_type TEXT PRIMARY KEY,
      last_number INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      file_number TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      paper_file_number TEXT NOT NULL DEFAULT '',
      case_number TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      client_id TEXT NOT NULL,
      case_type TEXT NOT NULL,
      litigation_degree TEXT NOT NULL DEFAULT 'ابتدائي',
      court TEXT NOT NULL,
      circuit TEXT NOT NULL DEFAULT '',
      opponent TEXT NOT NULL,
      assigned_lawyer_id TEXT,
      assigned_lawyer_name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('open', 'pending', 'closed')),
      opened_at TEXT NOT NULL,
      next_hearing_date TEXT NOT NULL DEFAULT '',
      judgment_date TEXT NOT NULL DEFAULT '',
      appeal_deadline TEXT NOT NULL DEFAULT '',
      physical_archive_location TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE RESTRICT,
      FOREIGN KEY (assigned_lawyer_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS case_timeline (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK (event_type IN ('opened', 'note', 'status_change', 'hearing', 'document', 'task')),
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      author_name TEXT NOT NULL,
      event_date TEXT NOT NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS hearings (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      court TEXT NOT NULL,
      session_date_time TEXT NOT NULL,
      outcome TEXT NOT NULL DEFAULT '',
      next_session_date TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      assignee_id TEXT,
      assignee_name TEXT NOT NULL,
      due_date TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
      status TEXT NOT NULL CHECK (status IN ('todo', 'in_progress', 'done')),
      case_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS archive_cabinets (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS archive_drawers (
      id TEXT PRIMARY KEY,
      cabinet_id TEXT NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 50,
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (cabinet_id) REFERENCES archive_cabinets(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS archive_folders (
      id TEXT PRIMARY KEY,
      drawer_id TEXT NOT NULL,
      folder_code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      client_id TEXT,
      case_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (drawer_id) REFERENCES archive_drawers(id) ON DELETE RESTRICT,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      file_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      doc_category TEXT NOT NULL,
      case_id TEXT,
      client_id TEXT,
      folder_id TEXT,
      drawer_id TEXT,
      added_at TEXT NOT NULL,
      uploaded_by TEXT NOT NULL,
      demo_summary TEXT NOT NULL DEFAULT '',
      is_demo_only INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
      FOREIGN KEY (folder_id) REFERENCES archive_folders(id) ON DELETE SET NULL,
      FOREIGN KEY (drawer_id) REFERENCES archive_drawers(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS powers_of_attorney (
      id TEXT PRIMARY KEY,
      paper_file_number TEXT NOT NULL DEFAULT '',
      poa_number TEXT NOT NULL UNIQUE,
      poa_type TEXT NOT NULL,
      client_id TEXT,
      client_name_snapshot TEXT NOT NULL DEFAULT '',
      attorney_name TEXT NOT NULL,
      notary_office TEXT NOT NULL,
      issue_date TEXT NOT NULL,
      expiry_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('active', 'expired', 'revoked')),
      case_id TEXT,
      physical_archive_location TEXT NOT NULL DEFAULT '',
      electronic_doc_ref TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS admin_works (
      id TEXT PRIMARY KEY,
      paper_file_number TEXT NOT NULL DEFAULT '',
      work_number TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      work_type TEXT NOT NULL,
      authority TEXT NOT NULL,
      assigned_to TEXT NOT NULL,
      client_id TEXT,
      case_id TEXT,
      work_date TEXT NOT NULL,
      due_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('pending', 'in_progress', 'completed')),
      physical_archive_location TEXT NOT NULL DEFAULT '',
      electronic_doc_ref TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS account_entries (
      id TEXT PRIMARY KEY,
      entry_number TEXT NOT NULL UNIQUE,
      entry_type TEXT NOT NULL CHECK (entry_type IN ('fee_agreement', 'payment_received', 'case_expense', 'office_expense')),
      title TEXT NOT NULL,
      amount REAL NOT NULL,
      entry_date TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'نقدي',
      client_id TEXT,
      case_id TEXT,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE SET NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS system_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lookup_terms (
      id TEXT PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN (
        'case_types',
        'litigation_degrees',
        'poa_types',
        'admin_work_types',
        'doc_categories',
        'payment_methods'
      )),
      label TEXT NOT NULL,
      appeal_days INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE(category, label)
    );

    CREATE INDEX IF NOT EXISTS idx_cases_client_id ON cases(client_id);
    CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
    CREATE INDEX IF NOT EXISTS idx_timeline_case_id ON case_timeline(case_id);
    CREATE INDEX IF NOT EXISTS idx_hearings_case_id ON hearings(case_id);
    CREATE INDEX IF NOT EXISTS idx_hearings_date ON hearings(session_date_time);
    CREATE INDEX IF NOT EXISTS idx_tasks_case_id ON tasks(case_id);
    CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
    CREATE INDEX IF NOT EXISTS idx_documents_case_id ON documents(case_id);
    CREATE INDEX IF NOT EXISTS idx_documents_client_id ON documents(client_id);
    CREATE INDEX IF NOT EXISTS idx_documents_folder_id ON documents(folder_id);
    CREATE INDEX IF NOT EXISTS idx_documents_added_at ON documents(added_at);
    CREATE INDEX IF NOT EXISTS idx_poa_client_id ON powers_of_attorney(client_id);
    CREATE INDEX IF NOT EXISTS idx_poa_status ON powers_of_attorney(status);
    CREATE INDEX IF NOT EXISTS idx_admin_works_status ON admin_works(status);
    CREATE INDEX IF NOT EXISTS idx_account_entries_type ON account_entries(entry_type);
    CREATE INDEX IF NOT EXISTS idx_lookup_terms_category ON lookup_terms(category, sort_order, created_at);
  `);

  // Safe migration for pre-existing local SQLite databases
  const usersTableMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get() as { sql?: string } | undefined;

  if (usersTableMeta?.sql && !usersTableMeta.sql.includes("'maintenance'")) {
    const preCols = new Set(
      (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name)
    );
    const usernameExpr = preCols.has('username') ? 'username' : "''";
    const passHashExpr = preCols.has('password_hash') ? 'password_hash' : "''";
    const hiddenExpr = preCols.has('is_hidden') ? 'is_hidden' : '0';
    const permsExpr = preCols.has('permissions_json') ? 'permissions_json' : "''";

    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        DROP TABLE IF EXISTS users_migrated;
        CREATE TABLE users_migrated (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL DEFAULT '',
          password_hash TEXT NOT NULL DEFAULT '',
          full_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          phone TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL CHECK (role IN ('admin', 'lawyer', 'archivist', 'maintenance')),
          specialty TEXT NOT NULL DEFAULT '',
          is_active INTEGER NOT NULL DEFAULT 1,
          is_hidden INTEGER NOT NULL DEFAULT 0,
          permissions_json TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );
        INSERT INTO users_migrated (id, username, password_hash, full_name, email, phone, role, specialty, is_active, is_hidden, permissions_json, created_at)
        SELECT id, ${usernameExpr}, ${passHashExpr}, full_name, email, phone, role, specialty, is_active, ${hiddenExpr}, ${permsExpr}, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_migrated RENAME TO users;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // ignore rollback error
      }
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const userColNames = new Set(userColumns.map((c) => c.name));
  if (!userColNames.has('username')) {
    db.exec("ALTER TABLE users ADD COLUMN username TEXT NOT NULL DEFAULT ''");
  }
  if (!userColNames.has('password_hash')) {
    db.exec("ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT ''");
  }
  if (!userColNames.has('is_hidden')) {
    db.exec('ALTER TABLE users ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0');
  }
  if (!userColNames.has('permissions_json')) {
    db.exec("ALTER TABLE users ADD COLUMN permissions_json TEXT NOT NULL DEFAULT ''");
  }

  const officeColumns = db.prepare('PRAGMA table_info(office_settings)').all() as Array<{ name: string }>;
  const officeColNames = new Set(officeColumns.map((c) => c.name));
  if (officeColumns.length > 0 && !officeColNames.has('is_configured')) {
    db.exec('ALTER TABLE office_settings ADD COLUMN is_configured INTEGER NOT NULL DEFAULT 0');
  }
  if (officeColumns.length > 0 && !officeColNames.has('theme_id')) {
    db.exec("ALTER TABLE office_settings ADD COLUMN theme_id TEXT NOT NULL DEFAULT 'classic-navy'");
  }
  if (officeColumns.length > 0 && !officeColNames.has('mobile_access_enabled')) {
    db.exec('ALTER TABLE office_settings ADD COLUMN mobile_access_enabled INTEGER NOT NULL DEFAULT 1');
  }
  const userColumnsForMobile = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  const userColNamesForMobile = new Set(userColumnsForMobile.map((c) => c.name));
  if (userColumnsForMobile.length > 0 && !userColNamesForMobile.has('allow_mobile_access')) {
    db.exec('ALTER TABLE users ADD COLUMN allow_mobile_access INTEGER NOT NULL DEFAULT 1');
  }

  const caseColumns = db.prepare('PRAGMA table_info(cases)').all() as Array<{ name: string }>;
  const caseColNames = new Set(caseColumns.map((c) => c.name));
  if (!caseColNames.has('paper_file_number')) {
    db.exec("ALTER TABLE cases ADD COLUMN paper_file_number TEXT NOT NULL DEFAULT ''");
  }
  if (!caseColNames.has('litigation_degree')) {
    db.exec("ALTER TABLE cases ADD COLUMN litigation_degree TEXT NOT NULL DEFAULT 'ابتدائي'");
  }
  if (!caseColNames.has('circuit')) {
    db.exec("ALTER TABLE cases ADD COLUMN circuit TEXT NOT NULL DEFAULT ''");
  }
  if (!caseColNames.has('judgment_date')) {
    db.exec("ALTER TABLE cases ADD COLUMN judgment_date TEXT NOT NULL DEFAULT ''");
  }
  if (!caseColNames.has('appeal_deadline')) {
    db.exec("ALTER TABLE cases ADD COLUMN appeal_deadline TEXT NOT NULL DEFAULT ''");
  }
  if (!caseColNames.has('physical_archive_location')) {
    db.exec("ALTER TABLE cases ADD COLUMN physical_archive_location TEXT NOT NULL DEFAULT ''");
  }

  const poaColumns = db.prepare('PRAGMA table_info(powers_of_attorney)').all() as Array<{ name: string }>;
  const poaColNames = new Set(poaColumns.map((c) => c.name));
  if (!poaColNames.has('paper_file_number')) {
    db.exec("ALTER TABLE powers_of_attorney ADD COLUMN paper_file_number TEXT NOT NULL DEFAULT ''");
  }

  const admColumns = db.prepare('PRAGMA table_info(admin_works)').all() as Array<{ name: string }>;
  const admColNames = new Set(admColumns.map((c) => c.name));
  if (!admColNames.has('paper_file_number')) {
    db.exec("ALTER TABLE admin_works ADD COLUMN paper_file_number TEXT NOT NULL DEFAULT ''");
  }

  const sessionColumns = db.prepare('PRAGMA table_info(sessions)').all() as Array<{ name: string }>;
  const sessionColNames = new Set(sessionColumns.map((c) => c.name));
  if (sessionColumns.length > 0 && !sessionColNames.has('session_id')) {
    db.exec("ALTER TABLE sessions ADD COLUMN session_id TEXT NOT NULL DEFAULT ''");
  }
  if (sessionColumns.length > 0 && !sessionColNames.has('device_type')) {
    db.exec("ALTER TABLE sessions ADD COLUMN device_type TEXT NOT NULL DEFAULT 'desktop'");
  }
  if (sessionColumns.length > 0 && !sessionColNames.has('device_id')) {
    db.exec("ALTER TABLE sessions ADD COLUMN device_id TEXT NOT NULL DEFAULT ''");
  }
  if (sessionColumns.length > 0 && !sessionColNames.has('device_label')) {
    db.exec("ALTER TABLE sessions ADD COLUMN device_label TEXT NOT NULL DEFAULT ''");
  }
  if (sessionColumns.length > 0 && !sessionColNames.has('last_seen_at')) {
    db.exec("ALTER TABLE sessions ADD COLUMN last_seen_at TEXT NOT NULL DEFAULT ''");
  }
  db.exec(`
    UPDATE sessions
    SET session_id = 'sid_' || substr(hex(randomblob(8)), 1, 12)
    WHERE session_id = '' OR session_id IS NULL;
  `);

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(lower(username)) WHERE username != '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_cases_paper_file_number ON cases(paper_file_number) WHERE paper_file_number != '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_poa_paper_file_number ON powers_of_attorney(paper_file_number) WHERE paper_file_number != '';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_works_paper_file_number ON admin_works(paper_file_number) WHERE paper_file_number != '';
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  `);
}
