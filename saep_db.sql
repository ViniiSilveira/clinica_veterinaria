CREATE DATABASE IF NOT EXISTS clinica_veterinaria
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE clinica_veterinaria;

CREATE TABLE IF NOT EXISTS usuario (
    id_usuario INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    senha VARCHAR(255) NOT NULL,
    tipo_usuario VARCHAR(30) NOT NULL DEFAULT 'Atendente'
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tutor (
    id_tutor INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    cpf VARCHAR(255),
    email VARCHAR(100)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pet (
    id_pet INT PRIMARY KEY AUTO_INCREMENT,
    nome VARCHAR(100) NOT NULL,
    raca VARCHAR(50),
    data_nascimento DATE,
    id_tutor INT NOT NULL,
    especie VARCHAR(50),
    CONSTRAINT fk_pet_tutor FOREIGN KEY (id_tutor)
      REFERENCES tutor (id_tutor)
      ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS agendamento (
    id_agendamento INT PRIMARY KEY AUTO_INCREMENT,
    data_agendamento DATETIME NOT NULL,
    motivo VARCHAR(255) NOT NULL,
    id_pet INT NOT NULL,
    CONSTRAINT fk_agendamento_pet FOREIGN KEY (id_pet)
      REFERENCES pet (id_pet)
      ON UPDATE CASCADE ON DELETE RESTRICT
) ENGINE=InnoDB;
