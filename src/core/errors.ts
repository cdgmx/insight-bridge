declare global {
  interface ErrorConstructor {
    captureStackTrace(
      targetObject: object,
      constructorOpt?: new (...args: unknown[]) => unknown,
    ): void;
  }
}

export class InsightBridgeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = this.constructor.name;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}

export class ConnectionError extends InsightBridgeError {
  constructor(message: string) {
    super(`Connection error: ${message}`);
  }
}

export class AuthenticationError extends InsightBridgeError {
  constructor(message: string) {
    super(`Authentication error: ${message}`);
  }
}

export class QueryError extends InsightBridgeError {
  constructor(message: string) {
    super(message);
  }
}

export class ResourceNotFoundError extends InsightBridgeError {
  constructor(message: string) {
    super(`Resource not found: ${message}`);
  }
}

export class ValidationError extends InsightBridgeError {
  constructor(message: string) {
    super(`Validation error: ${message}`);
  }
}

export class DataConversionError extends InsightBridgeError {
  constructor(message: string) {
    super(`Data conversion error: ${message}`);
  }
}

export class TimeoutError extends InsightBridgeError {
  constructor(message: string) {
    super(`Timeout error: ${message}`);
  }
}

export function isInsightBridgeError(error: unknown): error is InsightBridgeError {
  return error instanceof InsightBridgeError;
}

export function formatInsightBridgeError(error: InsightBridgeError): string {
  if (error instanceof ConnectionError) {
    return `Connection Error: ${error.message}`;
  } else if (error instanceof AuthenticationError) {
    return `Authentication Error: ${error.message}`;
  } else if (error instanceof QueryError) {
    return `Query Error: ${error.message}`;
  } else if (error instanceof ResourceNotFoundError) {
    return `Resource Not Found: ${error.message}`;
  } else if (error instanceof ValidationError) {
    return `Validation Error: ${error.message}`;
  } else if (error instanceof DataConversionError) {
    return `Data Conversion Error: ${error.message}`;
  } else if (error instanceof TimeoutError) {
    return `Timeout Error: ${error.message}`;
  } else {
    return `InsightBridge Error: ${error.message}`;
  }
}
