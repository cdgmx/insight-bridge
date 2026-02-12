import { SpanStatusCode, trace } from '@opentelemetry/api';
import { AdxConnection } from './connection.js';
import { executeQuery, transformQueryResult } from './query.js';
import { showTables, showTable, showFunctions, showFunction } from './schema.js';
import {
  ConnectionHandle,
  ConnectInput,
  ListTablesInput,
  DescribeTableInput,
  ListFunctionsInput,
  DescribeFunctionInput,
  RunQueryInput,
  TableInfo,
  TableSchema,
  FunctionInfo,
  FunctionDetails,
  QueryResult,
  InsightProvider,
} from '../../providers/types.js';
import { InsightBridgeConfig } from '../../config/config.js';

const tracer = trace.getTracer('adx-provider');

export class AdxProvider implements InsightProvider {
  id = 'adx';
  displayName = 'Azure Data Explorer';
  queryLanguage = 'KQL';

  private connection: AdxConnection | null = null;
  private config: InsightBridgeConfig;
  private handle: ConnectionHandle | null = null;

  constructor(config: InsightBridgeConfig) {
    this.config = config;
  }

  async connect(input: ConnectInput): Promise<ConnectionHandle> {
    return tracer.startActiveSpan('adx.connect', async span => {
      try {
        this.connection = new AdxConnection(this.config);

        const result = await this.connection.initialize(
          input.clusterUrl,
          input.database,
        );

        this.handle = {
          providerId: this.id,
          clusterUrl: input.clusterUrl,
          database: input.database,
          metadata: {
            authMethod: input.authMethod || this.config.adxAuthMethod,
          },
        };

        span.setStatus({ code: SpanStatusCode.OK });
        return this.handle;
      } catch (error) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
    });
  }

  async listTables(
    _connection: ConnectionHandle,
    _input: ListTablesInput,
  ): Promise<TableInfo[]> {
    if (!this.connection) {
      throw new Error('Connection not initialized');
    }

    const rawTables = await showTables(this.connection);

    return rawTables.map(t => ({
      name: t.TableName,
      database: t.DatabaseName,
      folder: t.Folder || undefined,
      description: t.DocString || undefined,
    }));
  }

  async describeTable(
    _connection: ConnectionHandle,
    input: DescribeTableInput,
  ): Promise<TableSchema> {
    if (!this.connection) {
      throw new Error('Connection not initialized');
    }

    const schema = await showTable(this.connection, input.tableName);

    return {
      tableName: schema.tableName,
      databaseName: schema.databaseName,
      columns: schema.columns.map(c => ({
        name: c.name,
        type: c.type,
        isNullable: c.isNullable,
        ordinal: c.ordinal,
      })),
    };
  }

  async listFunctions(
    _connection: ConnectionHandle,
    _input: ListFunctionsInput,
  ): Promise<FunctionInfo[]> {
    if (!this.connection) {
      throw new Error('Connection not initialized');
    }

    const rawFunctions = await showFunctions(this.connection);

    return rawFunctions.map(f => ({
      name: f.Name,
      description: f.DocString,
    }));
  }

  async describeFunction(
    _connection: ConnectionHandle,
    input: DescribeFunctionInput,
  ): Promise<FunctionDetails> {
    if (!this.connection) {
      throw new Error('Connection not initialized');
    }

    const fn = await showFunction(this.connection, input.functionName);

    return {
      name: fn.Name,
      parameters: fn.Parameters,
      body: fn.Body,
      folder: fn.Folder,
      description: fn.DocString,
    };
  }

  async runQuery(
    _connection: ConnectionHandle,
    input: RunQueryInput,
  ): Promise<QueryResult> {
    if (!this.connection) {
      throw new Error('Connection not initialized');
    }

    const limit = input.limit || 20;
    const modifiedQuery = `${input.query} | take ${limit + 1}`;

    const rawResult = await executeQuery(this.connection, modifiedQuery);
    const transformed = transformQueryResult(rawResult, this.config);

    const hasMoreDataAvailable = transformed.data.length > limit;
    const availableData = hasMoreDataAvailable
      ? transformed.data.slice(0, limit)
      : transformed.data;

    return {
      name: transformed.name,
      data: availableData,
      metadata: {
        rowCount: availableData.length,
        isPartial: hasMoreDataAvailable || availableData.length > limit,
        requestedLimit: limit,
        hasMoreResults: hasMoreDataAvailable || availableData.length > limit,
        ...(transformed.queryStatistics && {
          queryStatistics: transformed.queryStatistics,
        }),
      },
      queryStatistics: transformed.queryStatistics,
    };
  }
}
