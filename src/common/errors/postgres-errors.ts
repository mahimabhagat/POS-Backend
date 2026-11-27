import { QueryFailedError } from 'typeorm';

export const PG_UNIQUE_VIOLATION = '23505';
export const PG_FOREIGN_KEY_VIOLATION = '23503';
export const PG_CHECK_VIOLATION = '23514';
export const PG_INVALID_TEXT_REPRESENTATION = '22P02';

interface PgDriverError {
  code?: string;
  constraint?: string;
}

export function pgError(err: unknown): PgDriverError | null {
  if (!(err instanceof QueryFailedError)) return null;
  return (err as QueryFailedError & { driverError?: PgDriverError }).driverError ?? null;
}

export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const pgErr = pgError(err);
  if (!pgErr || pgErr.code !== PG_UNIQUE_VIOLATION) return false;
  return !constraint || pgErr.constraint === constraint;
}
