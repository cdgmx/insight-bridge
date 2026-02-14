import { formatQueryResult, QueryResult } from '../output/markdown.js';

export interface ResponseLimitOptions {
  maxLength: number;
  minRows: number;
  format: 'json' | 'markdown';
  formatOptions?: {
    maxColumnWidth?: number;
    showMetadata?: boolean;
  };
}

export interface ResponseLimitResult {
  content: string;
  optimalRowCount: number;
  wasReduced: boolean;
  originalRowCount: number;
  finalCharCount: number;
}

function createResponseWithRowCount(
  baseResponse: QueryResult,
  rowCount: number,
  options: ResponseLimitOptions,
): string {
  const limitedResponse: QueryResult = {
    ...baseResponse,
    data: baseResponse.data.slice(0, rowCount),
    metadata: {
      ...baseResponse.metadata,
      rowCount: rowCount,
      isPartial:
        rowCount < baseResponse.data.length || baseResponse.metadata.isPartial,
      hasMoreResults:
        rowCount < baseResponse.data.length ||
        baseResponse.metadata.hasMoreResults,
      reducedForResponseSize: rowCount < baseResponse.data.length,
      originalRowsAvailable: baseResponse.data.length,
      globalCharLimit: options.maxLength,
      responseCharCount: 0,
    },
    message:
      rowCount < baseResponse.data.length
        ? 'Row count reduced to fit response size limit. Use more specific filters for larger datasets.'
        : baseResponse.message,
  };

  const formattedResponse = formatQueryResult(
    limitedResponse,
    options.format,
    options.formatOptions,
  );

  if (options.format === 'json') {
    try {
      const parsedResponse = JSON.parse(formattedResponse);
      if (parsedResponse.metadata) {
        parsedResponse.metadata.responseCharCount = formattedResponse.length;
      }
      return JSON.stringify(parsedResponse, null, 2);
    } catch {
      return formattedResponse;
    }
  }

  return formattedResponse;
}

export function findOptimalRowCount(
  baseResponse: QueryResult,
  options: ResponseLimitOptions,
): ResponseLimitResult {
  const originalRowCount = baseResponse.data.length;

  if (originalRowCount === 0) {
    const content = formatQueryResult(
      baseResponse,
      options.format,
      options.formatOptions,
    );
    return {
      content,
      optimalRowCount: 0,
      wasReduced: false,
      originalRowCount: 0,
      finalCharCount: content.length,
    };
  }

  const fullResponse = createResponseWithRowCount(
    baseResponse,
    originalRowCount,
    options,
  );
  if (fullResponse.length <= options.maxLength) {
    return {
      content: fullResponse,
      optimalRowCount: originalRowCount,
      wasReduced: false,
      originalRowCount,
      finalCharCount: fullResponse.length,
    };
  }

  let low = options.minRows;
  let high = originalRowCount;
  let bestFitRowCount = options.minRows;
  let bestFitContent = '';

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const testResponse = createResponseWithRowCount(baseResponse, mid, options);

    if (testResponse.length <= options.maxLength) {
      bestFitRowCount = mid;
      bestFitContent = testResponse;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  if (!bestFitContent) {
    bestFitContent = createResponseWithRowCount(
      baseResponse,
      options.minRows,
      options,
    );
    bestFitRowCount = options.minRows;
  }

  return {
    content: bestFitContent,
    optimalRowCount: bestFitRowCount,
    wasReduced: true,
    originalRowCount,
    finalCharCount: bestFitContent.length,
  };
}

export function limitResponseSize(
  baseResponse: QueryResult,
  options: ResponseLimitOptions,
): ResponseLimitResult {
  if (options.maxLength < 100) {
    throw new Error('Global response limit must be at least 100 characters');
  }

  if (options.minRows < 0) {
    throw new Error('Minimum rows must be non-negative');
  }

  return findOptimalRowCount(baseResponse, options);
}
