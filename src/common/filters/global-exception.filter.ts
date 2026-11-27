import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AppException } from '../errors/app.exception';
import { ErrorCode } from '../errors/error-codes';
import {
  PG_CHECK_VIOLATION,
  PG_FOREIGN_KEY_VIOLATION,
  PG_INVALID_TEXT_REPRESENTATION,
  PG_UNIQUE_VIOLATION,
  pgError,
} from '../errors/postgres-errors';

interface ErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

const CODE_BY_STATUS: Record<number, ErrorCode> = {
  400: ErrorCode.VALIDATION_ERROR,
  401: ErrorCode.UNAUTHORIZED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
};

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const [status, body] = this.toResponse(exception);

    if (status >= 500) {
      this.logger.error(
        `${req.method} ${req.url} -> ${status}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    res.status(status).json({
      statusCode: status,
      ...body,
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }

  private toResponse(exception: unknown): [number, ErrorBody] {
    if (exception instanceof AppException) {
      return [
        exception.getStatus(),
        { code: exception.code, message: exception.message, details: exception.details },
      ];
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse() as string | { message?: string | string[] };
      const raw = typeof response === 'string' ? response : response.message;
      if (Array.isArray(raw)) {
        return [
          status,
          {
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Request validation failed',
            details: { errors: raw },
          },
        ];
      }
      return [status, { code: CODE_BY_STATUS[status] ?? 'HTTP_ERROR', message: raw ?? exception.message }];
    }

    const pg = pgError(exception);
    switch (pg?.code) {
      case PG_UNIQUE_VIOLATION:
        return [HttpStatus.CONFLICT, { code: ErrorCode.CONFLICT, message: 'Resource already exists' }];
      case PG_CHECK_VIOLATION:
      case PG_FOREIGN_KEY_VIOLATION:
        return [
          HttpStatus.CONFLICT,
          { code: ErrorCode.CONFLICT, message: 'Operation violates a data constraint' },
        ];
      case PG_INVALID_TEXT_REPRESENTATION:
        return [
          HttpStatus.BAD_REQUEST,
          { code: ErrorCode.VALIDATION_ERROR, message: 'Malformed identifier' },
        ];
    }

    return [
      HttpStatus.INTERNAL_SERVER_ERROR,
      { code: ErrorCode.INTERNAL_ERROR, message: 'An unexpected error occurred' },
    ];
  }
}
