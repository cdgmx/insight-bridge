import { SpanStatusCode, trace } from '@opentelemetry/api';
import { QueryError } from '../../core/errors.js';
import { criticalLog, debugLog } from '../../core/utils.js';
import { AdxQueryResult } from './types.js';
import { InsightBridgeConfig } from '../../config/config.js';
import { AdxConnection } from './connection.js';

export interface TransformedQueryResult {
  name?: string;
  data: Array<Record<string, any>>;
  rawResult: AdxQueryResult;
  queryStatistics?: {
    totalCpu?: string;
    executionTime?: string;
    extentsTotal?: number;
    extentsScanned?: number;
    resourceUsage?: Record<string, any>;
  };
}

const tracer = trace.getTracer('adx-queries');

function extractQueryStatistics(rawResult: AdxQueryResult): {
  totalCpu?: string;
  executionTime?: string;
  extentsTotal?: number;
  extentsScanned?: number;
  resourceUsage?: Record<string, any>;
} {
  const statistics: {
    totalCpu?: string;
    executionTime?: string;
    extentsTotal?: number;
    extentsScanned?: number;
    resourceUsage?: Record<string, any>;
  } = {};

  try {
    const rawAny = rawResult as any;

    let queryCompletionTable = null;

    if (
      rawAny.statusTable &&
      rawAny.statusTable.name === 'QueryCompletionInformation'
    ) {
      if (
        (!rawAny.statusTable.data || rawAny.statusTable.data.length === 0) &&
        rawAny.statusTable._rows &&
        rawAny.statusTable._rows.length > 0
      ) {
        rawAny.statusTable.data = rawAny.statusTable._rows;
      }

      if (rawAny.statusTable.data && rawAny.statusTable.data.length > 0) {
        queryCompletionTable = rawAny.statusTable;
      }
    }

    if (!queryCompletionTable) {
      const allTables = rawAny.tables || [];
      const foundTable = allTables.find(
        (table: any) => table.name === 'QueryCompletionInformation',
      );
      if (foundTable) {
        if (
          (!foundTable.data || foundTable.data.length === 0) &&
          foundTable._rows &&
          foundTable._rows.length > 0
        ) {
          foundTable.data = foundTable._rows;
        }

        if (foundTable.data && foundTable.data.length > 0) {
          queryCompletionTable = foundTable;
        }
      }
    }

    if (
      queryCompletionTable &&
      queryCompletionTable.data &&
      queryCompletionTable.data.length > 0
    ) {
      const columns = queryCompletionTable.columns || [];

      const convertedRows = queryCompletionTable.data.map((rowArray: any[]) => {
        const obj: any = {};
        if (columns && columns.length > 0) {
          columns.forEach((column: any, columnIndex: number) => {
            const columnName =
              column.ColumnName || column.name || `Column${columnIndex}`;
            obj[columnName] = rowArray[columnIndex];
          });
        } else {
          rowArray.forEach((value: any, colIndex: number) => {
            obj[`Column${colIndex}`] = value;
          });
        }
        return obj;
      });

      const resourceConsumptionRow = convertedRows.find(
        (row: any) => row.EventTypeName === 'QueryResourceConsumption',
      );

      if (resourceConsumptionRow && resourceConsumptionRow.Payload) {
        try {
          const payload = JSON.parse(resourceConsumptionRow.Payload);

          if (payload.resource_usage) {
            const resourceUsage = payload.resource_usage;

            if (resourceUsage.cpu && resourceUsage.cpu['total cpu']) {
              statistics.totalCpu = resourceUsage.cpu['total cpu'];
            }
          }

          if (payload.ExecutionTime !== undefined) {
            statistics.executionTime = `${payload.ExecutionTime}s`;
          }

          if (
            payload.input_dataset_statistics &&
            payload.input_dataset_statistics.extents
          ) {
            const extents = payload.input_dataset_statistics.extents;
            if (extents.total !== undefined) {
              statistics.extentsTotal = extents.total;
            }
            if (extents.scanned !== undefined) {
              statistics.extentsScanned = extents.scanned;
            }
          }

          statistics.resourceUsage = { ...payload };
        } catch (parseError) {
          debugLog(
            `Error parsing QueryResourceConsumption payload: ${parseError}`,
          );
        }
      }

      const completionData = convertedRows[0] || {};

      if (completionData.TotalCpu !== undefined) {
        statistics.totalCpu = String(completionData.TotalCpu);
      }
      if (completionData.ExecutionTime !== undefined) {
        statistics.executionTime = String(completionData.ExecutionTime);
      }
      if (completionData.Duration !== undefined) {
        statistics.executionTime = String(completionData.Duration);
      }
    }

    const primaryResults = rawResult.primaryResults || [];
    for (const result of primaryResults) {
      if (result.name && result.name.toLowerCase().includes('completion')) {
        debugLog(
          `Found completion info in primaryResults: ${JSON.stringify(result)}`,
        );
      }
    }

    const dataSetCompletion = rawAny.dataSetCompletion;
    if (dataSetCompletion) {
      debugLog(`DataSetCompletion found: ${JSON.stringify(dataSetCompletion)}`);
    }

    debugLog(`Extracted statistics: ${JSON.stringify(statistics)}`);
  } catch (error) {
    debugLog(`Error extracting query statistics: ${error}`);
  }

  return statistics;
}

export async function executeQuery(
  connection: AdxConnection,
  query: string,
): Promise<AdxQueryResult> {
  return tracer.startActiveSpan('executeQuery', async span => {
    try {
      span.setAttribute('query', query);

      debugLog(`Executing query: ${query}`);

      if (!connection.isInitialized()) {
        throw new QueryError('Connection not initialized');
      }

      const database = connection.getDatabase();
      span.setAttribute('database', database);

      const result = await connection.executeQuery(database, query);

      debugLog('Query executed successfully');
      span.setStatus({ code: SpanStatusCode.OK });

      return result;
    } catch (error) {
      let errorMessage = error instanceof Error ? error.message : String(error);

      if (error && typeof error === 'object' && 'response' in error) {
        const response = (error as any).response;
        if (response?.data?.error?.['@message']) {
          errorMessage = response.data.error['@message'];
        } else if (response?.data?.error?.message) {
          errorMessage = response.data.error.message;
        }
      }

      criticalLog(`Failed to execute query: ${errorMessage}`);

      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorMessage,
      });

      throw new QueryError(errorMessage);
    } finally {
      span.end();
    }
  });
}

export function transformQueryResult(
  rawResult: AdxQueryResult,
  config?: InsightBridgeConfig,
): TransformedQueryResult {
  debugLog('Transforming query result using column metadata');

  if (!rawResult.primaryResults || rawResult.primaryResults.length === 0) {
    debugLog('No primary results found');
    return {
      name: 'query_result',
      data: [],
      rawResult,
    };
  }

  const primaryResult = rawResult.primaryResults[0];
  const rawRows = (primaryResult as any)._rows || [];
  const columns = (primaryResult as any).columns || [];

  debugLog(`Found ${rawRows.length} rows and ${columns.length} columns`);
  debugLog(`Columns: ${JSON.stringify(columns)}`);

  const transformedRows = rawRows.map((row: any[]) => {
    const obj: any = {};

    if (columns && columns.length > 0) {
      columns.forEach((column: any, columnIndex: number) => {
        const columnName =
          column.ColumnName || column.name || `Column${columnIndex}`;
        obj[columnName] = row[columnIndex];
      });
    } else {
      row.forEach((value: any, index: number) => {
        obj[`Column${index}`] = value;
      });
    }

    return obj;
  });

  debugLog(
    `Transformation complete: ${transformedRows.length} rows transformed`,
  );

  const queryStatistics = config?.enableQueryStatistics
    ? extractQueryStatistics(rawResult)
    : undefined;

  const result: TransformedQueryResult = {
    name: primaryResult.name || 'query_result',
    data: transformedRows,
    rawResult,
  };

  if (queryStatistics && Object.keys(queryStatistics).length > 0) {
    result.queryStatistics = queryStatistics;
  }

  return result;
}

export async function executeQueryWithTransformation(
  connection: AdxConnection,
  query: string,
  config?: InsightBridgeConfig,
): Promise<TransformedQueryResult> {
  return tracer.startActiveSpan(
    'executeQueryWithTransformation',
    async span => {
      try {
        span.setAttribute('query', query);

        const rawResult = await executeQuery(connection, query);

        const transformedResult = transformQueryResult(rawResult, config);

        span.setStatus({ code: SpanStatusCode.OK });
        return transformedResult;
      } catch (error) {
        let errorMessage =
          error instanceof Error ? error.message : String(error);

        if (error && typeof error === 'object' && 'response' in error) {
          const response = (error as any).response;
          if (response?.data?.error?.['@message']) {
            errorMessage = response.data.error['@message'];
          } else if (response?.data?.error?.message) {
            errorMessage = response.data.error.message;
          }
        }

        criticalLog(`Failed to execute and transform query: ${errorMessage}`);

        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: errorMessage,
        });

        if (error instanceof QueryError) {
          throw error;
        }

        throw new QueryError(errorMessage);
      } finally {
        span.end();
      }
    },
  );
}

export async function executeManagementCommand(
  connection: AdxConnection,
  command: string,
): Promise<any> {
  return tracer.startActiveSpan('executeManagementCommand', async span => {
    try {
      span.setAttribute('command', command);

      debugLog(`Executing management command: ${command}`);

      if (!connection.isInitialized()) {
        throw new QueryError('Connection not initialized');
      }

      const database = connection.getDatabase();
      span.setAttribute('database', database);

      const result = await connection.executeQuery(database, command);

      debugLog('Management command executed successfully');
      span.setStatus({ code: SpanStatusCode.OK });

      return result;
    } catch (error) {
      let errorMessage = error instanceof Error ? error.message : String(error);

      if (error && typeof error === 'object' && 'response' in error) {
        const response = (error as any).response;
        if (response?.data?.error?.['@message']) {
          errorMessage = response.data.error['@message'];
        } else if (response?.data?.error?.message) {
          errorMessage = response.data.error.message;
        }
      }

      criticalLog(`Failed to execute management command: ${errorMessage}`);

      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorMessage,
      });

      throw new QueryError(errorMessage);
    } finally {
      span.end();
    }
  });
}

export default {
  executeQuery,
  executeQueryWithTransformation,
  transformQueryResult,
  executeManagementCommand,
};
