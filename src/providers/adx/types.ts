export interface AdxConnectionParams {
  clusterUrl: string;
  database: string;
}

export interface AdxTableParams {
  database: string;
}

export interface AdxTableSchemaParams {
  tableName: string;
}

export interface AdxQueryParams {
  query: string;
}

export interface AdxColumnSchema {
  name: string;
  type: string;
  isNullable?: boolean;
  ordinal?: number;
  description?: string;
}

export interface AdxTableSchema {
  tableName: string;
  databaseName: string;
  columns: AdxColumnSchema[];
  folder?: string;
  description?: string;
}

export interface AdxQueryResultRow {
  [key: string]: string | number | boolean | null | undefined | Date;
}

export interface AdxQueryResultTable {
  name: string;
  data: AdxQueryResultRow[];
}

export interface AdxQueryResult {
  tables: AdxQueryResultTable[];
  primaryResults: {
    name: string;
    data: AdxQueryResultRow[];
  }[];
}

export interface AdxTableListItem {
  TableName: string;
  DatabaseName: string;
  Folder?: string | null;
  DocString?: string | null;
}

export interface AdxFunctionListItem {
  Name: string;
  DocString?: string;
}

export interface AdxFunctionSchema {
  Name: string;
  Parameters: string;
  Body: string;
  Folder?: string;
  DocString?: string;
}
