// Sistema de Gestão de Clínica Veterinária: API, autenticação e MySQL.
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");

const root = path.join(__dirname, "..");
const keyfile = path.join(root, ".chaves.json");
if (!fs.existsSync(keyfile)) {
  fs.writeFileSync(
    keyfile,
    JSON.stringify({
      aes: crypto.randomBytes(32).toString("hex"),
      jwt: crypto.randomBytes(32).toString("hex"),
    }),
    { mode: 0o600 },
  );
}
const keys = JSON.parse(fs.readFileSync(keyfile, "utf8"));
const aesKey = Buffer.from(keys.aes, "hex");
if (aesKey.length !== 32) {
  throw new Error("A chave de criptografia local é inválida.");
}

function encryptCpf(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", aesKey, iv);
  const ciphertext = Buffer.concat([
    cipher.update(String(value).trim(), "utf8"),
    cipher.final(),
  ]);
  return `enc:v1:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${ciphertext.toString("base64url")}`;
}

function decryptCpf(value) {
  if (value == null || value === "") return value;
  const [prefix, version, encodedIv, encodedTag, encodedCiphertext, ...extra] =
    String(value).split(":");
  if (
    prefix !== "enc" ||
    version !== "v1" ||
    !encodedIv ||
    !encodedTag ||
    !encodedCiphertext ||
    extra.length
  ) {
    throw new Error("Formato de CPF criptografado inválido.");
  }
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    aesKey,
    Buffer.from(encodedIv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(encodedTag, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

const db = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_DATABASE || "clinica_veterinaria",
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,
});

const models = {
  tutor: {
    fields: ["nome", "cpf", "email"],
    required: ["nome"],
  },
  pet: {
    fields: ["nome", "raca", "data_nascimento", "id_tutor", "especie"],
    required: ["nome", "id_tutor"],
  },
  agendamento: {
    fields: ["data_agendamento", "motivo", "id_pet"],
    required: ["data_agendamento", "motivo", "id_pet"],
  },
};
const idField = (table) => `id_${table}`;
const wrap = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

async function ensureCpfStorage(conn) {
  const [columns] = await conn.query("SHOW COLUMNS FROM tutor");
  let cpfColumn = columns.find((column) => column.Field === "cpf");
  const hasCampo = columns.some((column) => column.Field === "campo");
  if (!cpfColumn && hasCampo) {
    await conn.query(
      "ALTER TABLE tutor CHANGE COLUMN campo cpf VARCHAR(255) NULL",
    );
    cpfColumn = { Type: "varchar(255)" };
  } else if (!cpfColumn) {
    await conn.query("ALTER TABLE tutor ADD COLUMN cpf VARCHAR(255) NULL");
    cpfColumn = { Type: "varchar(255)" };
  }

  const size = /^varchar\((\d+)\)$/i.exec(cpfColumn.Type);
  if (!size || Number(size[1]) < 255) {
    await conn.query("ALTER TABLE tutor MODIFY COLUMN cpf VARCHAR(255) NULL");
  }

  await conn.beginTransaction();
  try {
    const [tutors] = await conn.query(
      "SELECT id_tutor, cpf FROM tutor WHERE cpf IS NOT NULL AND cpf <> '' FOR UPDATE",
    );
    for (const tutor of tutors) {
      if (String(tutor.cpf).startsWith("enc:v1:")) {
        decryptCpf(tutor.cpf);
      } else {
        await conn.execute(
          "UPDATE tutor SET cpf = ? WHERE id_tutor = ?",
          [encryptCpf(tutor.cpf), tutor.id_tutor],
        );
      }
    }
    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  }
}

async function init() {
  // Cria o schema antes de abrir conexões do pool que já selecionam esse banco.
  const bootstrap = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  });
  try {
    await bootstrap.query(
      "CREATE DATABASE IF NOT EXISTS clinica_veterinaria DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
    );
  } finally {
    await bootstrap.end();
  }
  const sql = fs.readFileSync(path.join(root, "clinica_veterinaria.sql"), "utf8");
  const conn = await db.getConnection();
  try {
    for (const statement of sql.split(";").map((part) => part.trim()).filter(Boolean)) {
      await conn.query(statement);
    }
    await ensureCpfStorage(conn);
    const [[admin]] = await conn.execute(
      "SELECT id_usuario FROM usuario WHERE email = ?",
      ["admin@clinica.local"],
    );
    if (!admin) {
      const hash = await bcrypt.hash("Clinica@123", 12);
      await conn.execute(
        "INSERT INTO usuario (nome, email, senha, tipo_usuario) VALUES (?, ?, ?, ?)",
        ["Administrador", "admin@clinica.local", hash, "Administrador"],
      );
    }
  } finally {
    conn.release();
  }
}

const app = express();
app.use(express.json({ limit: "100kb" }));
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/login", wrap(async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const senha = String(req.body.senha || "");
  const [[user]] = await db.execute("SELECT * FROM usuario WHERE email = ?", [email]);
  if (!user || !(await bcrypt.compare(senha, user.senha))) {
    return res.status(401).json({ erro: "E-mail ou senha inválidos." });
  }
  const token = jwt.sign(
    { id: user.id_usuario, nome: user.nome, tipo: user.tipo_usuario },
    keys.jwt,
    { expiresIn: "30m", algorithm: "HS256" },
  );
  res.json({ token, nome: user.nome, tipo: user.tipo_usuario });
}));

app.use("/api", (req, res, next) => {
  try {
    const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    req.user = jwt.verify(token, keys.jwt, { algorithms: ["HS256"] });
    next();
  } catch {
    res.status(401).json({ erro: "Sessão inválida ou expirada. Entre novamente." });
  }
});
app.get("/api/me", (req, res) => res.json({ nome: req.user.nome, tipo: req.user.tipo }));

app.get("/api/resumo", wrap(async (req, res) => {
  const [[tutores]] = await db.query("SELECT COUNT(*) AS total FROM tutor");
  const [[pets]] = await db.query("SELECT COUNT(*) AS total FROM pet");
  const [[agendamentos]] = await db.query(
    "SELECT COUNT(*) AS total FROM agendamento WHERE data_agendamento >= NOW()",
  );
  res.json({ tutores: tutores.total, pets: pets.total, agendamentos: agendamentos.total });
}));

app.get("/api/:table", wrap(async (req, res) => {
  const table = req.params.table;
  if (!Object.hasOwn(models, table)) return res.sendStatus(404);
  const q = String(req.query.q || "").trim();
  let rows;
  if (table === "tutor") {
    [rows] = await db.query(
      "SELECT id_tutor, nome, cpf, email FROM tutor WHERE nome LIKE ? OR COALESCE(email, '') LIKE ? ORDER BY nome",
      [`%${q}%`, `%${q}%`],
    );
    rows = rows.map((row) => ({ ...row, cpf: decryptCpf(row.cpf) }));
  } else if (table === "pet") {
    [rows] = await db.query(
      `SELECT p.id_pet, p.nome, p.especie, p.raca, p.data_nascimento,
              p.id_tutor, t.nome AS tutor
       FROM pet p JOIN tutor t ON t.id_tutor = p.id_tutor
       WHERE p.nome LIKE ? OR p.especie LIKE ? OR t.nome LIKE ?
       ORDER BY p.nome`,
      [`%${q}%`, `%${q}%`, `%${q}%`],
    );
  } else {
    [rows] = await db.query(
      `SELECT a.id_agendamento, a.data_agendamento, a.motivo,
              a.id_pet, p.nome AS pet, p.especie, t.nome AS tutor
       FROM agendamento a
       JOIN pet p ON p.id_pet = a.id_pet
       JOIN tutor t ON t.id_tutor = p.id_tutor
       WHERE p.nome LIKE ? OR t.nome LIKE ? OR a.motivo LIKE ?
       ORDER BY a.data_agendamento`,
      [`%${q}%`, `%${q}%`, `%${q}%`],
    );
    rows = rows.map((row) => ({
      ...row,
      data_agendamento: row.data_agendamento
        ? String(row.data_agendamento).replace(" ", "T").slice(0, 16)
        : "",
    }));
  }
  res.json(rows);
}));

function validateDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value));
}
function validateDateTime(value) {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(value));
}
async function save(req, res) {
  const table = req.params.table;
  const model = models[table];
  if (!model) return res.sendStatus(404);
  const editing = req.method === "PUT";
  const data = req.body || {};
  if (model.required.some((field) => String(data[field] ?? "").trim() === "")) {
    return res.status(400).json({ erro: "Preencha todos os campos obrigatórios." });
  }
  if (table === "pet" && data.data_nascimento && !validateDate(data.data_nascimento)) {
    return res.status(400).json({ erro: "Informe uma data de nascimento válida." });
  }
  if (table === "agendamento" && !validateDateTime(data.data_agendamento)) {
    return res.status(400).json({ erro: "Informe uma data e horário válidos." });
  }
  const cpf = table === "tutor" ? String(data.cpf || "").replace(/\D/g, "") : "";
  if (cpf && cpf.length !== 11) {
    return res.status(400).json({ erro: "Informe um CPF com 11 dígitos." });
  }
  const fields = model.fields;
  const values = fields.map((field) => {
    const value = data[field];
    if (field === "cpf") return cpf ? encryptCpf(cpf) : null;
    if (field.startsWith("id_")) return value ? Number(value) : null;
    if (field === "data_agendamento") return value.replace("T", " ") + ":00";
    return value === "" || value === undefined ? null : String(value).trim();
  });
  try {
    let result;
    if (editing) {
      const [[found]] = await db.execute(
        `SELECT ${idField(table)} FROM ${table} WHERE ${idField(table)} = ?`,
        [Number(req.params.id)],
      );
      if (!found) return res.status(404).json({ erro: "Registro não encontrado." });
      [result] = await db.execute(
        `UPDATE ${table} SET ${fields.map((field) => `${field} = ?`).join(", ")} WHERE ${idField(table)} = ?`,
        [...values, Number(req.params.id)],
      );
    } else {
      [result] = await db.execute(
        `INSERT INTO ${table} (${fields.join(", ")}) VALUES (${fields.map(() => "?").join(", ")})`,
        values,
      );
    }
    res.json({ ok: true, id: result.insertId || Number(req.params.id) });
  } catch (error) {
    if (error.code === "ER_NO_REFERENCED_ROW_2") {
      return res.status(400).json({ erro: "O tutor ou pet selecionado não foi encontrado." });
    }
    throw error;
  }
}
app.post("/api/:table", wrap(save));
app.put("/api/:table/:id", wrap(save));
app.delete("/api/:table/:id", wrap(async (req, res) => {
  const table = req.params.table;
  if (!Object.hasOwn(models, table)) return res.sendStatus(404);
  try {
    const [result] = await db.execute(
      `DELETE FROM ${table} WHERE ${idField(table)} = ?`,
      [Number(req.params.id)],
    );
    if (!result.affectedRows) return res.status(404).json({ erro: "Registro não encontrado." });
    res.json({ ok: true });
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({ erro: "Não é possível excluir: existem registros vinculados a este cadastro." });
    }
    throw error;
  }
}));

app.use((error, req, res, next) => {
  console.error(error);
  res.status(500).json({ erro: "Ocorreu um erro interno. Confira o servidor e o banco de dados." });
});

const port = Number(process.env.PORT || 3000);
init()
  .then(() => app.listen(port, () => console.log(`Clínica Veterinária disponível em http://localhost:${port}`)))
  .catch((error) => {
    console.error("Não foi possível iniciar o sistema:", error.message);
    process.exit(1);
  });
