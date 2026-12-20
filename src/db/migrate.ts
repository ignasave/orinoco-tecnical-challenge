import { createDbConnection, initSchema } from './client.js';

async function main() {
  const { client } = createDbConnection();
  try {
    await initSchema(client);
    console.log('Database schema initialized.');
  } finally {
    client.close();
  }
}

void main();
