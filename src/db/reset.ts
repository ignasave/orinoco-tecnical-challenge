import { createDbConnection, initSchema } from './client.js';
import { seedOrinocoDatabase } from './seed-data.js';

async function main() {
  const { client, db } = createDbConnection();
  try {
    await initSchema(client);
    await seedOrinocoDatabase(db);
    console.log('Database reset to initial Orinoco demo state.');
  } finally {
    client.close();
  }
}

void main();
