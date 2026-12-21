CREATE DATABASE IF NOT EXISTS inventory
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE inventory;

CREATE TABLE IF NOT EXISTS accounts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    fullname VARCHAR(150) NOT NULL,
    date_of_birth DATE NULL,
    address TEXT NULL,
    phone_number VARCHAR(20) NULL,
    role ENUM('admin', 'manager', 'staff') NOT NULL DEFAULT 'staff',
    department VARCHAR(100) NULL,
    department_id INT NULL,
    position VARCHAR(100) NULL,
    profile_image VARCHAR(255) NULL,
    qr_code LONGTEXT NULL,
    qr_token VARCHAR(255) NULL UNIQUE,
    qr_updated_at DATETIME NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS delete_history (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    actor_id INT NULL,
    actor_username VARCHAR(100) NOT NULL,
    actor_name VARCHAR(150) NOT NULL,
    item_type VARCHAR(80) NOT NULL,
    item_id VARCHAR(100) NOT NULL,
    item_name VARCHAR(255) NOT NULL,
    details JSON NULL,
    deleted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_delete_history_deleted_at (deleted_at),
    INDEX idx_delete_history_actor (actor_id),
    INDEX idx_delete_history_item (item_type, item_id),
    CONSTRAINT fk_delete_history_actor
        FOREIGN KEY (actor_id) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS account_menu_permissions (
    account_id INT NOT NULL,
    menu_key VARCHAR(50) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (account_id, menu_key),
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS menu_controller_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_id INT NULL,
    changed_by INT NULL,
    menu_keys JSON NULL,
    action VARCHAR(20) NOT NULL DEFAULT 'update',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description TEXT NULL,
  created_by  INT NULL,
  updated_by  INT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (created_by) REFERENCES accounts(id) ON DELETE SET NULL,
  FOREIGN KEY (updated_by) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS category_history (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  category_id INT NOT NULL,
  action      ENUM('create','update','delete') NOT NULL,
  changed_by  INT NULL,
  changes     JSON NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_category (category_id),
  FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS stationary (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(150) NOT NULL,
  barcode        VARCHAR(64) NOT NULL UNIQUE,
  sku            VARCHAR(64) NULL UNIQUE,
  unit           VARCHAR(50) NULL,
  description    TEXT NULL,
  price_per_unit DECIMAL(12,2) NOT NULL DEFAULT 0,
  quantity       INT NOT NULL DEFAULT 0,
  low_stock_threshold INT NOT NULL DEFAULT 5,
  total_price    DECIMAL(14,2) NOT NULL DEFAULT 0,
  category_id    INT NULL,
  image          VARCHAR(255) NULL,
  created_by     INT NULL,
  updated_by     INT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NULL ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_stationary_barcode  (barcode),
  INDEX idx_stationary_category (category_id),
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by)  REFERENCES accounts(id)   ON DELETE SET NULL,
  FOREIGN KEY (updated_by)  REFERENCES accounts(id)   ON DELETE SET NULL
);

SET @stationary_unit_exists = (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'stationary'
    AND COLUMN_NAME = 'unit'
);
SET @stationary_unit_sql = IF(
  @stationary_unit_exists = 0,
  'ALTER TABLE stationary ADD COLUMN unit VARCHAR(50) NULL AFTER sku',
  'SELECT 1'
);
PREPARE stationary_unit_stmt FROM @stationary_unit_sql;
EXECUTE stationary_unit_stmt;
DEALLOCATE PREPARE stationary_unit_stmt;

CREATE TABLE IF NOT EXISTS stationary_history (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  stationary_id INT NOT NULL,
  action        ENUM('create','update','delete') NOT NULL,
  changed_by    INT NULL,
  changes       JSON NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_stationary (stationary_id),
  FOREIGN KEY (changed_by)    REFERENCES accounts(id)   ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS restock_history (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  stationary_id  INT NOT NULL,
  action         ENUM('restock','adjust') NOT NULL DEFAULT 'restock',
  quantity_added INT NOT NULL,
  quantity_before INT NOT NULL,
  quantity_after  INT NOT NULL,
  unit           VARCHAR(50) NULL,
  unit_cost      DECIMAL(12,2) NULL,
  total_cost     DECIMAL(14,2) NULL,
  note           VARCHAR(255) NULL,
  changed_by     INT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_restock_stationary (stationary_id),
  INDEX idx_restock_created    (created_at),
  FOREIGN KEY (stationary_id) REFERENCES stationary(id) ON DELETE CASCADE,
  FOREIGN KEY (changed_by)    REFERENCES accounts(id)   ON DELETE SET NULL
);

SET @restock_history_unit_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'restock_history'
    AND COLUMN_NAME = 'unit'
);
SET @restock_history_unit_sql = IF(
  @restock_history_unit_exists = 0,
  'ALTER TABLE restock_history ADD COLUMN unit VARCHAR(50) NULL AFTER quantity_after',
  'SELECT 1'
);
PREPARE restock_history_unit_stmt FROM @restock_history_unit_sql;
EXECUTE restock_history_unit_stmt;
DEALLOCATE PREPARE restock_history_unit_stmt;

CREATE TABLE IF NOT EXISTS notifications (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  type           ENUM('low_stock','out_of_stock','restock','system') NOT NULL DEFAULT 'system',
  title          VARCHAR(150) NOT NULL,
  message        VARCHAR(255) NOT NULL,
  stationary_id  INT NULL,
  stationary_name VARCHAR(150) NULL,
  quantity       INT NULL,
  threshold      INT NULL,
  is_read        TINYINT(1) NOT NULL DEFAULT 0,
  created_by     INT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_read    (is_read),
  INDEX idx_notif_created (created_at),
  INDEX idx_notif_stationary (stationary_id),
  FOREIGN KEY (stationary_id) REFERENCES stationary(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by)    REFERENCES accounts(id)   ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS departments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE,
    created_by INT,
    updated_by INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES accounts(id) ON DELETE SET NULL,
    FOREIGN KEY (updated_by) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS department_history (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    department_id INT NOT NULL,
    action        ENUM('create','update','delete') NOT NULL,
    changed_by    INT NULL,
    changes       JSON NULL,
    created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_department (department_id),
    FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
);

-- Migrate legacy account department names into the normalized department table.
SET @accounts_department_id_exists = (
    SELECT COUNT(*)
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'accounts'
      AND COLUMN_NAME = 'department_id'
);
SET @accounts_department_migration_sql = IF(
    @accounts_department_id_exists = 0,
    'ALTER TABLE accounts ADD COLUMN department_id INT NULL AFTER department',
    'SELECT 1'
);
PREPARE accounts_department_migration_stmt FROM @accounts_department_migration_sql;
EXECUTE accounts_department_migration_stmt;
DEALLOCATE PREPARE accounts_department_migration_stmt;

INSERT IGNORE INTO departments (name)
SELECT DISTINCT TRIM(a.department)
FROM accounts a
WHERE a.department IS NOT NULL AND TRIM(a.department) <> '';

UPDATE accounts a
JOIN departments d ON d.name = TRIM(a.department)
SET a.department_id = d.id
WHERE a.id > 0
  AND a.department_id IS NULL
  AND a.department IS NOT NULL
  AND TRIM(a.department) <> '';

UPDATE accounts
SET department = NULL
WHERE id > 0 AND department IS NOT NULL;

SET @accounts_department_fk_exists = (
    SELECT COUNT(*)
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'accounts'
      AND COLUMN_NAME = 'department_id'
      AND REFERENCED_TABLE_NAME = 'departments'
);
SET @accounts_department_fk_sql = IF(
    @accounts_department_fk_exists = 0,
    'ALTER TABLE accounts ADD CONSTRAINT fk_accounts_department_id FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL',
    'SELECT 1'
);
PREPARE accounts_department_fk_stmt FROM @accounts_department_fk_sql;
EXECUTE accounts_department_fk_stmt;
DEALLOCATE PREPARE accounts_department_fk_stmt;

CREATE TABLE IF NOT EXISTS withdrawals (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_id INT NOT NULL,
    department_id INT NULL,
    total_items INT NOT NULL DEFAULT 0,
    total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
    notes TEXT NULL,
    withdrawn_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE CASCADE,
    FOREIGN KEY (withdrawn_by) REFERENCES accounts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS withdrawal_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    withdrawal_id INT NOT NULL,
    stationary_id INT NULL,
    name VARCHAR(150) NOT NULL,
    barcode VARCHAR(50) NULL,
    sku VARCHAR(100) NULL,
    unit VARCHAR(50) NULL,
    price_per_unit DECIMAL(12,2) NOT NULL DEFAULT 0,
    quantity INT NOT NULL DEFAULT 0,
    total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
    image VARCHAR(255) NULL,
    FOREIGN KEY (withdrawal_id) REFERENCES withdrawals(id) ON DELETE CASCADE,
    FOREIGN KEY (stationary_id) REFERENCES stationary(id) ON DELETE SET NULL
);

SET @withdrawal_items_unit_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'withdrawal_items'
    AND COLUMN_NAME = 'unit'
);
SET @withdrawal_items_unit_sql = IF(
  @withdrawal_items_unit_exists = 0,
  'ALTER TABLE withdrawal_items ADD COLUMN unit VARCHAR(50) NULL AFTER sku',
  'SELECT 1'
);
PREPARE withdrawal_items_unit_stmt FROM @withdrawal_items_unit_sql;
EXECUTE withdrawal_items_unit_stmt;
DEALLOCATE PREPARE withdrawal_items_unit_stmt;

CREATE TABLE IF NOT EXISTS withdrawal_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    withdrawal_id INT NOT NULL,
    action ENUM('create','update','delete') NOT NULL,
    changed_by INT NULL,
    changes JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
);

-- Keep audit rows after deleting the related stock item or withdrawal.
SET @history_fk = (
    SELECT CONSTRAINT_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'stationary_history'
      AND COLUMN_NAME = 'stationary_id'
      AND REFERENCED_TABLE_NAME = 'stationary'
    LIMIT 1
);
SET @history_fk_sql = IF(
    @history_fk IS NULL,
    'SELECT 1',
    CONCAT('ALTER TABLE stationary_history DROP FOREIGN KEY `', REPLACE(@history_fk, '`', '``'), '`')
);
PREPARE history_fk_stmt FROM @history_fk_sql;
EXECUTE history_fk_stmt;
DEALLOCATE PREPARE history_fk_stmt;

SET @history_fk = (
    SELECT CONSTRAINT_NAME
    FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'withdrawal_history'
      AND COLUMN_NAME = 'withdrawal_id'
      AND REFERENCED_TABLE_NAME = 'withdrawals'
    LIMIT 1
);
SET @history_fk_sql = IF(
    @history_fk IS NULL,
    'SELECT 1',
    CONCAT('ALTER TABLE withdrawal_history DROP FOREIGN KEY `', REPLACE(@history_fk, '`', '``'), '`')
);
PREPARE history_fk_stmt FROM @history_fk_sql;
EXECUTE history_fk_stmt;
DEALLOCATE PREPARE history_fk_stmt;

CREATE TABLE IF NOT EXISTS account_menu_permissions (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_id INT NOT NULL,
    menu_key VARCHAR(50) NOT NULL,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NULL ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_account_menu (account_id, menu_key),
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS menu_controller_history (
    id INT AUTO_INCREMENT PRIMARY KEY,
    account_id INT NOT NULL,
    action ENUM('create', 'update', 'delete') NOT NULL,
    changed_by INT NULL,
    changes JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE,
    FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS classrooms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  class_name VARCHAR(100) NOT NULL,
  year INT NOT NULL,
  created_by INT DEFAULT NULL,
  updated_by INT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_classroom_year_name (year, class_name),
  KEY idx_classroom_year (year),
  KEY idx_classroom_name (class_name),
  CONSTRAINT fk_classroom_created_by FOREIGN KEY (created_by) REFERENCES accounts(id) ON DELETE SET NULL,
  CONSTRAINT fk_classroom_updated_by FOREIGN KEY (updated_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS classroom_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  classroom_id INT NULL,
  classroom_name VARCHAR(100) DEFAULT NULL,
  action ENUM('create','update','delete') NOT NULL,
  changed_by INT DEFAULT NULL,
  changes JSON DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_classroom_history_classroom (classroom_id),
  KEY idx_classroom_history_created (created_at),
  CONSTRAINT fk_classroom_history_classroom FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_classroom_history_changed_by FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS classroom_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  classroom_id INT NULL,
  total_items INT NOT NULL DEFAULT 0,
  total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  notes TEXT DEFAULT NULL,
  issued_by INT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_ci_classroom (classroom_id),
  CONSTRAINT fk_ci_classroom FOREIGN KEY (classroom_id) REFERENCES classrooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_ci_issued_by FOREIGN KEY (issued_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS classroom_item_lines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  classroom_item_id INT NOT NULL,
  stationary_id INT NULL,
  name VARCHAR(150) NOT NULL,
  barcode VARCHAR(50) NULL,
  sku VARCHAR(100) NULL,
  unit VARCHAR(50) NULL,
  price_per_unit DECIMAL(12,2) NOT NULL DEFAULT 0,
  quantity INT NOT NULL DEFAULT 0,
  total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  image VARCHAR(255) NULL,
  KEY idx_cil_parent (classroom_item_id),
  KEY idx_cil_stationary (stationary_id),
  CONSTRAINT fk_cil_parent FOREIGN KEY (classroom_item_id) REFERENCES classroom_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_cil_stationary FOREIGN KEY (stationary_id) REFERENCES stationary(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @classroom_item_lines_unit_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'classroom_item_lines'
    AND COLUMN_NAME = 'unit'
);
SET @classroom_item_lines_unit_sql = IF(
  @classroom_item_lines_unit_exists = 0,
  'ALTER TABLE classroom_item_lines ADD COLUMN unit VARCHAR(50) NULL AFTER sku',
  'SELECT 1'
);
PREPARE classroom_item_lines_unit_stmt FROM @classroom_item_lines_unit_sql;
EXECUTE classroom_item_lines_unit_stmt;
DEALLOCATE PREPARE classroom_item_lines_unit_stmt;

CREATE TABLE IF NOT EXISTS classroom_item_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  classroom_item_id INT NOT NULL,
  action ENUM('create','update','delete') NOT NULL,
  changed_by INT DEFAULT NULL,
  changes JSON DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_cih_parent (classroom_item_id),
  CONSTRAINT fk_cih_parent FOREIGN KEY (classroom_item_id) REFERENCES classroom_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_cih_changed_by FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS item_requests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_code VARCHAR(40) NOT NULL UNIQUE,
  requested_by INT NOT NULL,
  status ENUM('pending','approved','rejected','partial') DEFAULT 'pending',
  note TEXT NULL,
  total_items INT DEFAULT 0,
  approved_by INT NULL,
  approved_at DATETIME NULL,
  rejected_by INT NULL,
  rejected_at DATETIME NULL,
  reject_reason TEXT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_requested_by (requested_by),
  INDEX idx_status (status),
  CONSTRAINT fk_req_user FOREIGN KEY (requested_by) REFERENCES accounts(id) ON DELETE CASCADE,
  CONSTRAINT fk_req_approved_by FOREIGN KEY (approved_by) REFERENCES accounts(id) ON DELETE SET NULL,
  CONSTRAINT fk_req_rejected_by FOREIGN KEY (rejected_by) REFERENCES accounts(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS item_request_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  stationary_id INT NULL,           -- NULL when user typed a custom item
  item_name VARCHAR(150) NOT NULL,
  unit VARCHAR(50) NULL,
  price_per_unit DECIMAL(12,2) NOT NULL DEFAULT 0,
  quantity INT NOT NULL DEFAULT 0,
  total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
  is_custom TINYINT(1) DEFAULT 0,   -- 1 = typed by user, not from stationary
  stock_before INT NULL,
  stock_after INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_req_items_request (request_id),
  INDEX idx_req_items_stationary (stationary_id),
  CONSTRAINT fk_req_items_request FOREIGN KEY (request_id) REFERENCES item_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_req_items_stationary FOREIGN KEY (stationary_id) REFERENCES stationary(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- History of approvals / rejections
CREATE TABLE IF NOT EXISTS item_request_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  action ENUM('create','approve','reject','update') NOT NULL,
  changed_by INT NOT NULL,
  changes JSON NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_req_history_request (request_id),
  CONSTRAINT fk_req_history_request FOREIGN KEY (request_id) REFERENCES item_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_req_history_user FOREIGN KEY (changed_by) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS item_request_notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  request_id INT NOT NULL,
  recipient_id INT NULL,
  type ENUM('new_request','approved','rejected') NOT NULL,
  title VARCHAR(150) NOT NULL,
  message TEXT NULL,
  is_read TINYINT(1) DEFAULT 0,
  created_by INT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_req_notif_request (request_id),
  INDEX idx_req_notif_recipient_read_created (recipient_id, is_read, created_at),
  CONSTRAINT fk_req_notif_request FOREIGN KEY (request_id) REFERENCES item_requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_req_notif_recipient FOREIGN KEY (recipient_id) REFERENCES accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @req_notif_recipient_exists = (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'item_request_notifications'
    AND COLUMN_NAME = 'recipient_id'
);
SET @req_notif_recipient_sql = IF(
  @req_notif_recipient_exists = 0,
  'ALTER TABLE item_request_notifications ADD COLUMN recipient_id INT NULL AFTER request_id',
  'SELECT 1'
);
PREPARE req_notif_recipient_stmt FROM @req_notif_recipient_sql;
EXECUTE req_notif_recipient_stmt;
DEALLOCATE PREPARE req_notif_recipient_stmt;

SET @req_notif_recipient_index_exists = (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'item_request_notifications'
    AND INDEX_NAME = 'idx_req_notif_recipient_read_created'
);
SET @req_notif_recipient_index_sql = IF(
  @req_notif_recipient_index_exists = 0,
  'CREATE INDEX idx_req_notif_recipient_read_created ON item_request_notifications (recipient_id, is_read, created_at)',
  'SELECT 1'
);
PREPARE req_notif_recipient_index_stmt FROM @req_notif_recipient_index_sql;
EXECUTE req_notif_recipient_index_stmt;
DEALLOCATE PREPARE req_notif_recipient_index_stmt;

SET @req_notif_recipient_fk_exists = (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'item_request_notifications'
    AND CONSTRAINT_NAME = 'fk_req_notif_recipient'
);
SET @req_notif_recipient_fk_sql = IF(
  @req_notif_recipient_fk_exists = 0,
  'ALTER TABLE item_request_notifications ADD CONSTRAINT fk_req_notif_recipient FOREIGN KEY (recipient_id) REFERENCES accounts(id) ON DELETE CASCADE',
  'SELECT 1'
);
PREPARE req_notif_recipient_fk_stmt FROM @req_notif_recipient_fk_sql;
EXECUTE req_notif_recipient_fk_stmt;
DEALLOCATE PREPARE req_notif_recipient_fk_stmt;

select * from item_requests;
select * from item_request_items;
select * from item_request_history;
select * from item_request_notifications ;
select * from restock_history;
select * from stationary;
select * from delete_history;