import { SpanStatusCode, trace } from '@opentelemetry/api';
import { QueryError, ResourceNotFoundError } from '../../core/errors.js';
import { criticalLog, debugLog } from '../../core/utils.js';
import {
  AdxFunctionListItem,
  AdxFunctionSchema,
  AdxTableListItem,
  AdxTableSchema,
} from './types.js';
import { AdxConnection } from './connection.js';

const tracer = trace.getTracer('adx-schema');

export async function showTables(
  connection: AdxConnection,
): Promise<AdxTableListItem[]> {
  return tracer.startActiveSpan('showTables', async span => {
    try {
      if (!connection.isInitialized()) {
        throw new QueryError('Connection not initialized');
      }

      const database = connection.getDatabase();
      span.setAttribute('database', database);

      debugLog(`Listing tables in database: ${database}`);

      const result = await connection.executeQuery(database, '.show tables');

      if (!result.primaryResults || result.primaryResults.length === 0) {
        throw new QueryError(
          'No primary result found in show tables response',
        );
      }

      const primaryResult = result.primaryResults[0];

      if (!primaryResult) {
        throw new QueryError(
          'No primary result found in show tables response',
        );
      }

      const rowsData = (primaryResult as any)._rows || primaryResult.data;

      if (!rowsData || !Array.isArray(rowsData)) {
        throw new QueryError(
          'No valid primary result with data found in show tables response',
        );
      }

      const tablesData = rowsData.map((row: any[]) => ({
        TableName: row[0],
        DatabaseName: row[1],
        Folder: row[2],
        DocString: row[3],
      }));
      debugLog(
        `Successfully retrieved ${tablesData.length} tables from database ${database}`,
      );

      span.setStatus({ code: SpanStatusCode.OK });

      return tablesData;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      criticalLog(`Failed to list tables: ${errorMessage}`);

      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorMessage,
      });

      throw new QueryError(`Failed to list tables: ${errorMessage}`);
    } finally {
      span.end();
    }
  });
}

export async function showTable(
  connection: AdxConnection,
  tableName: string,
): Promise<AdxTableSchema> {
  return tracer.startActiveSpan('showTable', async span => {
    try {
      span.setAttribute('tableName', tableName);

      const database = connection.getDatabase();
      span.setAttribute('database', database);

      debugLog(
        `Getting schema for table: ${tableName} in database: ${database}`,
      );

      if (!connection.isInitialized()) {
        throw new QueryError('Connection not initialized');
      }

      const result = await connection.executeQuery(
        database,
        `${tableName} | getschema`,
      );

      if (!result.primaryResults || result.primaryResults.length === 0) {
        throw new QueryError(
          'No primary result found in show table response',
        );
      }

      const primaryResult =
        result.primaryResults.find(
          (pr: any) =>
            ((pr.data && pr.data.length > 0) ||
              ((pr as any)._rows && (pr as any)._rows.length > 0)) &&
            pr.name !== 'QueryStatus' &&
            !pr.name.startsWith('@'),
        ) || result.primaryResults[0];

      if (!primaryResult) {
        throw new QueryError(
          'No primary result found in show table response',
        );
      }

      const rowsData = (primaryResult as any)._rows || primaryResult.data;

      if (!rowsData || !Array.isArray(rowsData)) {
        throw new QueryError(
          'No primary result with data found in show table response',
        );
      }

      const columns = rowsData.map((row: any[], index: number) => ({
        name: row[0],
        type: row[3],
        ordinal: index,
        isNullable: true,
      }));

      const tableSchema: AdxTableSchema = {
        tableName: tableName,
        databaseName: database,
        columns: columns,
      };

      span.setStatus({ code: SpanStatusCode.OK });

      return tableSchema;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      criticalLog(`Failed to get table schema: ${errorMessage}`);

      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorMessage,
      });

      if (error instanceof ResourceNotFoundError) {
        throw error;
      }

      throw new QueryError(`Failed to get table schema: ${errorMessage}`);
    } finally {
      span.end();
    }
  });
}

export async function showFunctions(
  connection: AdxConnection,
): Promise<AdxFunctionListItem[]> {
  return tracer.startActiveSpan('showFunctions', async span => {
    try {
      if (!connection.isInitialized()) {
        throw new QueryError('Connection not initialized');
      }

      const database = connection.getDatabase();
      span.setAttribute('database', database);

      debugLog(`Listing functions in database: ${database}`);

      const result = await connection.executeQuery(
        database,
        '.show functions | project Name, DocString',
      );

      if (!result.primaryResults || result.primaryResults.length === 0) {
        throw new QueryError(
          'No primary result found in show functions response',
        );
      }

      const primaryResult =
        result.primaryResults.find(
          (pr: any) =>
            ((pr.data && pr.data.length > 0) ||
              ((pr as any)._rows && (pr as any)._rows.length > 0)) &&
            pr.name !== 'QueryStatus' &&
            !pr.name.startsWith('@'),
        ) || result.primaryResults[0];

      if (!primaryResult) {
        throw new QueryError(
          'No primary result found in show functions response',
        );
      }

      const rowsData = (primaryResult as any)._rows || primaryResult.data;

      if (!rowsData || !Array.isArray(rowsData)) {
        throw new QueryError(
          'No primary result with data found in show functions response',
        );
      }

      const functionsData = rowsData.map((row: any[]) => ({
        Name: row[0],
        DocString: row[1],
      }));

      debugLog(
        `Successfully retrieved ${functionsData.length} functions from database ${database}`,
      );

      span.setStatus({ code: SpanStatusCode.OK });

      return functionsData;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      criticalLog(`Failed to list functions: ${errorMessage}`);

      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorMessage,
      });

      throw new QueryError(`Failed to list functions: ${errorMessage}`);
    } finally {
      span.end();
    }
  });
}

export async function showFunction(
  connection: AdxConnection,
  functionName: string,
): Promise<AdxFunctionSchema> {
  return tracer.startActiveSpan('showFunction', async span => {
    try {
      span.setAttribute('functionName', functionName);

      const database = connection.getDatabase();
      span.setAttribute('database', database);

      debugLog(
        `Getting details for function: ${functionName} in database: ${database}`,
      );

      if (!connection.isInitialized()) {
        throw new QueryError('Connection not initialized');
      }

      const result = await connection.executeQuery(
        database,
        `.show function ${functionName}`,
      );

      if (!result.primaryResults || result.primaryResults.length === 0) {
        throw new QueryError(
          'No primary result found in show function response',
        );
      }

      const primaryResult =
        result.primaryResults.find(
          (pr: any) =>
            ((pr.data && pr.data.length > 0) ||
              ((pr as any)._rows && (pr as any)._rows.length > 0)) &&
            pr.name !== 'QueryStatus' &&
            !pr.name.startsWith('@'),
        ) || result.primaryResults[0];

      if (!primaryResult) {
        throw new QueryError(
          'No primary result found in show function response',
        );
      }

      const rowsData = (primaryResult as any)._rows || primaryResult.data;

      if (!rowsData || !Array.isArray(rowsData)) {
        throw new QueryError(
          'No primary result with data found in show function response',
        );
      }

      if (rowsData.length === 0) {
        throw new ResourceNotFoundError(
          `Function '${functionName}' not found`,
        );
      }

      const functionRow = rowsData[0];
      const functionSchema: AdxFunctionSchema = {
        Name: functionRow[0],
        Parameters: functionRow[1] || '',
        Body: functionRow[2] || '',
        Folder: functionRow[3] || '',
        DocString: functionRow[4] || '',
      };

      debugLog(
        `Successfully retrieved function details for ${functionName} from database ${database}`,
      );

      span.setStatus({ code: SpanStatusCode.OK });

      return functionSchema;
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      criticalLog(`Failed to get function details: ${errorMessage}`);

      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: errorMessage,
      });

      if (error instanceof ResourceNotFoundError) {
        throw error;
      }

      throw new QueryError(
        `Failed to get function details: ${errorMessage}`,
      );
    } finally {
      span.end();
    }
  });
}
