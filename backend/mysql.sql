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
  description    TEXT NULL,
  price_per_unit DECIMAL(12,2) NOT NULL DEFAULT 0,
  quantity       INT NOT NULL DEFAULT 0,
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
    department_id INT NOT NULL,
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
    price_per_unit DECIMAL(12,2) NOT NULL DEFAULT 0,
    quantity INT NOT NULL DEFAULT 0,
    total_price DECIMAL(12,2) NOT NULL DEFAULT 0,
    image VARCHAR(255) NULL,
    FOREIGN KEY (withdrawal_id) REFERENCES withdrawals(id) ON DELETE CASCADE,
    FOREIGN KEY (stationary_id) REFERENCES stationary(id) ON DELETE SET NULL
);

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



select * from accounts;
select * from categories;
select * from category_history;
select * from stationary;
select * from stationary_history;
select * from departments;
select * from withdrawals;
select * from withdrawal_items;
select * from withdrawal_history;