import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Pool as PoolType } from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

declare global {
  var _postgresPool: PoolType | undefined;
}

function shouldUseSsl(host: string | undefined): boolean {
  if (!host) return false;
  if (process.env.SQL_SSL === 'false') return false;
  if (process.env.SQL_SSL === 'true') return true;
  // Unix socket paths (Cloud SQL Auth Proxy) start with '/' and do not use TLS;
  // remote TCP hostnames (e.g. Neon, Supabase, Cloud SQL Public IP on Vercel) use TLS.
  return !host.startsWith('/');
}

export const createPool = () => {
  if (!global._postgresPool) {
    const host = process.env.SQL_HOST;
    const useSsl = shouldUseSsl(host);

    global._postgresPool = new Pool({
      host,
      port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err: Error) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
