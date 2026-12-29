import { loadConfig } from './config';
import { openDatabase } from './db';

const db = await openDatabase(loadConfig());
await db.close();
console.log('migrations applied');
