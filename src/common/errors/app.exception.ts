import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from './error-codes';

export class AppException extends HttpException {
  constructor(
    status: HttpStatus,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super({ code, message, details }, status);
  }

  static notFound(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    return new AppException(HttpStatus.NOT_FOUND, code, message, details);
  }

  static forbidden(code: ErrorCode, message: string) {
    return new AppException(HttpStatus.FORBIDDEN, code, message);
  }

  static conflict(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    return new AppException(HttpStatus.CONFLICT, code, message, details);
  }

  static badRequest(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    return new AppException(HttpStatus.BAD_REQUEST, code, message, details);
  }

  static unprocessable(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    return new AppException(HttpStatus.UNPROCESSABLE_ENTITY, code, message, details);
  }
}
