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
    position VARCHAR(100) NULL,
    profile_image VARCHAR(255) NULL,
    qr_code LONGTEXT NULL,
    qr_token VARCHAR(255) NULL UNIQUE,
    qr_updated_at DATETIME NULL,
    is_active TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

select * from accounts;