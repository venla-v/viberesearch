import type { JWTVerifyGetKey } from 'jose';
import type { Config } from './config';
import type { DataCipher } from './crypto';
import type { Database } from './db';
import type { Mailer } from './mail';

export interface Context {
  config: Config;
  db: Database;
  cipher: DataCipher;
  mailer: Mailer;
  /** Overridable key sets for Apple/Google ID token verification (tests inject local keys). */
  jwks: { apple: JWTVerifyGetKey; google: JWTVerifyGetKey };
}
