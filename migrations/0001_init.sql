-- ERP Kuvam : schéma de départ (connexion, clients, commandes, journal).
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN','COMMERCIAL','COMPTABILITE','ATELIER')),
  pass_hash TEXT NOT NULL,
  pass_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE login_failures (email TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX login_failures_email ON login_failures(email, at);

CREATE TABLE clients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'Particulier' CHECK (kind IN ('Particulier','Revendeur','Entreprise')),
  phone TEXT, email TEXT, city TEXT, address TEXT, notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX clients_name ON clients(name COLLATE NOCASE);

-- ---------- Fabrication ----------
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO settings (key, value) VALUES ('calendar', '{"days":[6,0,1,2,3,4],"start":"08:00","end":"16:30"}');
CREATE TABLE closures (date TEXT PRIMARY KEY, label TEXT);  -- jours fériés / fermetures

CREATE TABLE workstations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  capacity INTEGER NOT NULL DEFAULT 1 CHECK (capacity BETWEEN 1 AND 20),  -- nombre de machines / personnes en parallèle
  position INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  unit TEXT NOT NULL DEFAULT 'pièce',
  stock REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  cost INTEGER NOT NULL DEFAULT 0,   -- prix d'achat unitaire (DA)
  supplier TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

-- Produits fabriqués. Un produit peut être relié à une variante de la boutique (même article).
CREATE TABLE products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  variante_id INTEGER UNIQUE,         -- variante de kuvam-decoration.com
  finished_stock INTEGER NOT NULL DEFAULT 0,  -- stock de produits finis (si non relié à la boutique)
  price INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE bom (                     -- nomenclature : matières pour UNE unité
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  material_id INTEGER NOT NULL REFERENCES materials(id),
  qty REAL NOT NULL CHECK (qty > 0),
  PRIMARY KEY (product_id, material_id)
);
CREATE TABLE routing (                 -- gamme : étapes de fabrication, dans l'ordre
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  step_name TEXT NOT NULL,
  workstation_id INTEGER NOT NULL REFERENCES workstations(id),
  setup_min INTEGER NOT NULL DEFAULT 0,
  minutes_per_unit REAL NOT NULL DEFAULT 0
);
CREATE INDEX routing_product ON routing(product_id, position);

CREATE TABLE counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL);

CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT NOT NULL UNIQUE,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  date TEXT NOT NULL,
  delivery_date TEXT,
  status TEXT NOT NULL DEFAULT 'Nouvelle' CHECK (status IN ('Nouvelle','Confirmée','En attente','En attente matière','Planifiée','En fabrication','Prête','Livrée','Annulée')),
  plan_note TEXT,                -- explication du planificateur (matière manquante, CNC occupée jusqu'au…)
  planned_start TEXT,            -- début prévu de la fabrication (AAAA-MM-JJTHH:MM, heure d'Algérie)
  planned_end TEXT,              -- fin prévue
  channel TEXT NOT NULL DEFAULT 'Direct' CHECK (channel IN ('Direct','Facebook/Instagram','Site web','Revendeur')),
  payment TEXT NOT NULL DEFAULT 'À la livraison' CHECK (payment IN ('À la livraison','Espèces','Virement','Chèque')),
  deposit INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  shop_ref TEXT UNIQUE,          -- référence KV-… si la commande vient de la boutique en ligne
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX orders_client ON orders(client_id);
CREATE INDEX orders_status ON orders(status, delivery_date);

CREATE TABLE order_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  variante_id INTEGER,           -- variante du catalogue de la boutique (kuvam-decoration), si elle vient de là
  product_id INTEGER REFERENCES products(id),
  label TEXT NOT NULL,
  qty REAL NOT NULL,
  unit_price INTEGER NOT NULL,
  from_stock INTEGER NOT NULL DEFAULT 0  -- unités prises dans le stock de produits finis
);
CREATE INDEX order_lines_order ON order_lines(order_id);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  user_id INTEGER, action TEXT NOT NULL, entity TEXT, entity_id INTEGER, details TEXT
);

CREATE TABLE tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  order_line_id INTEGER REFERENCES order_lines(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id),
  step_position INTEGER NOT NULL,
  step_name TEXT NOT NULL,
  workstation_id INTEGER NOT NULL REFERENCES workstations(id),
  lane INTEGER NOT NULL DEFAULT 0,   -- quelle machine du poste (si capacité > 1)
  qty REAL NOT NULL,
  duration_min INTEGER NOT NULL,
  planned_start TEXT NOT NULL,       -- AAAA-MM-JJTHH:MM
  planned_end TEXT NOT NULL,
  start_w INTEGER NOT NULL,          -- minutes ouvrées (axe du planificateur)
  end_w INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Planifiée' CHECK (status IN ('Planifiée','En cours','Faite')),
  worker TEXT,
  started_at TEXT, done_at TEXT
);
CREATE INDEX tasks_station ON tasks(workstation_id, status, start_w);
CREATE INDEX tasks_order ON tasks(order_id);

CREATE TABLE reservations (            -- matières réservées pour une commande planifiée
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  material_id INTEGER NOT NULL REFERENCES materials(id),
  qty REAL NOT NULL,
  PRIMARY KEY (order_id, material_id)
);
CREATE TABLE stock_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  material_id INTEGER NOT NULL REFERENCES materials(id),
  delta REAL NOT NULL, reason TEXT NOT NULL, order_id INTEGER, user_id INTEGER
);
