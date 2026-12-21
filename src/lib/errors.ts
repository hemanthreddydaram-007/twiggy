export type ErrorCode =
  | "UNAUTHORIZED"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "DIET_VIOLATION"
  | "ALLERGEN_VIOLATION"
  | "RESTAURANT_CLOSED"
  | "CART_RESTAURANT_CONFLICT"
  | "CART_EMPTY"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_ALREADY_USED"
  | "CONFIRMATION_CART_MISMATCH"
  | "CONFIRMATION_SAME_TURN_BLOCKED"
  | "USER_CONFIRMATION_MISSING"
  | "HIGH_VALUE_RECONFIRM_REQUIRED"
  | "HIGH_VALUE_SAME_TURN_BLOCKED"
  | "ORDER_NOT_CANCELLABLE"
  | "INTERNAL_ERROR";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly httpStatus: number;
  readonly details?: Record<string, unknown>;

  constructor(
    code: ErrorCode,
    httpStatus: number,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.httpStatus = httpStatus;
    this.details = details;
  }
}

export function toErrorResponse(err: unknown): Response {
  if (err instanceof AppError) {
    return Response.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      { status: err.httpStatus },
    );
  }

  return Response.json(
    {
      error: {
        code: "INTERNAL_ERROR" satisfies ErrorCode,
        message: "An unexpected error occurred.",
      },
    },
    { status: 500 },
  );
}

export function toMcpToolError(err: unknown) {
  const payload =
    err instanceof AppError
      ? {
          error_code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        }
      : {
          error_code: "INTERNAL_ERROR" satisfies ErrorCode,
          message: "An unexpected error occurred.",
        };

  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload),
      },
    ],
  };
}
