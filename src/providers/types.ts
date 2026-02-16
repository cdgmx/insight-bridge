export interface ConnectionHandle {
  providerId: string;
  clusterUrl: string;
  database: string;
  metadata?: Record<string, unknown>;
}

export interface ConnectInput {
  clusterUrl: string;
  database: string;
  authMethod?: string;
  credentials?: Record<string, unknown>;
}

export interface ListTablesInput {
  database?: string;
}

export interface DescribeTableInput {
  tableName: string;
  database?: string;
}

export interface ListFunctionsInput {
  database?: string;
}

export interface DescribeFunctionInput {
  functionName: string;
  database?: string;
}

export interface RunQueryInput {
  query: string;
  database?: string;
  limit?: number;
}

export interface DataSourceInfo {
  name: string;
  type: string;
  description?: string;
}

export interface TableInfo {
  name: string;
  database: string;
  folder?: string;
  description?: string;
}

export interface TableSchema {
  tableName: string;
  databaseName: string;
  columns: Array<{ name: string; type: string; isNullable?: boolean; ordinal?: number }>;
}

export interface FunctionInfo {
  name: string;
  description?: string;
}

export interface FunctionDetails {
  name: string;
  parameters: string;
  body: string;
  folder?: string;
  description?: string;
}

export interface QueryResult {
  name?: string;
  data: Array<Record<string, unknown>>;
  metadata?: Record<string, unknown>;
  queryStatistics?: {
    totalCpu?: string;
    executionTime?: string;
    extentsTotal?: number;
    extentsScanned?: number;
    resourceUsage?: Record<string, unknown>;
  };
}

export interface InsightProvider {
  id: string;
  displayName: string;
  queryLanguage: string;

  connect(input: ConnectInput): Promise<ConnectionHandle>;
  listTables(connection: ConnectionHandle, input: ListTablesInput): Promise<TableInfo[]>;
  describeTable(connection: ConnectionHandle, input: DescribeTableInput): Promise<TableSchema>;
  listFunctions?(connection: ConnectionHandle, input: ListFunctionsInput): Promise<FunctionInfo[]>;
  describeFunction?(connection: ConnectionHandle, input: DescribeFunctionInput): Promise<FunctionDetails>;
  runQuery(connection: ConnectionHandle, input: RunQueryInput): Promise<QueryResult>;
}
