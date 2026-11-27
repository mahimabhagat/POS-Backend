import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import configuration from '../../config/configuration';
import { buildDataSourceOptions } from '../typeorm-options';
import { seedDatabase, SEED_PASSWORD, USERS } from './seed-data';

loadEnv();

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV=production (the seed TRUNCATEs all tables).');
  }
  const dataSource = new DataSource(buildDataSourceOptions(configuration().database));
  await dataSource.initialize();
  try {
    await seedDatabase(dataSource);
    console.log('Seed complete. Sample logins (password for all: %s):', SEED_PASSWORD);
    Object.values(USERS).forEach((email) => console.log(`  - ${email}`));
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
