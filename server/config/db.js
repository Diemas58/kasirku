import 'dotenv/config';
import mysql from 'mysql2/promise';

const database = process.env.DB_NAME?.trim();

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  ...(database ? { database } : {}),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
});

export async function checkDatabaseConnection() {
  const [rows] = await pool.query('SELECT 1 AS ok');
  return rows[0]?.ok === 1;
}

export async function getDatabaseInfo() {
  const [rows] = await pool.query(
    'SELECT VERSION() AS version, DATABASE() AS db'
  );
  return rows[0];
}

export default pool;
