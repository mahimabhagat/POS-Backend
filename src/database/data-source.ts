import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import configuration from '../config/configuration';
import { buildDataSourceOptions } from './typeorm-options';

loadEnv();

export default new DataSource(buildDataSourceOptions(configuration().database));
