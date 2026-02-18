import { AdxConnection } from '../../../src/providers/adx/connection.js';
import { executeQuery } from '../../../src/providers/adx/query.js';
import { showTables } from '../../../src/providers/adx/schema.js';
import {
  queryExecutionResponses,
  tablesListResponse,
} from '../fixtures/query-execution-responses.js';

const createMockConnection = () => {
  const mockConnection = {
    isInitialized: jest.fn().mockReturnValue(true),
    getDatabase: jest.fn().mockReturnValue('ContosoSales'),
    executeQuery: jest.fn(),
  } as unknown as AdxConnection;

  return mockConnection;
};

describe('Query Execution Unit Tests', () => {
  let mockConnection: AdxConnection;

  beforeEach(() => {
    mockConnection = createMockConnection();
  });

  test('should execute simple table query with take limit', async () => {
    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(
      queryExecutionResponses.simpleTableQuery,
    );

    const result = await executeQuery(mockConnection, 'SalesFact | take 5');

    expect(result).toBeDefined();
    expect(result.primaryResults).toBeDefined();
    expect(result.primaryResults.length).toBeGreaterThan(0);

    const primaryResult = result.primaryResults[0];
    expect(primaryResult.data).toBeDefined();
    expect(Array.isArray(primaryResult.data)).toBe(true);
    expect(primaryResult.data.length).toBeGreaterThan(0);

    const firstRow = primaryResult.data[0];
    expect(firstRow).toHaveProperty('SalesAmount');
    expect(firstRow).toHaveProperty('TotalCost');
    expect(firstRow).toHaveProperty('DateKey');
    expect(firstRow).toHaveProperty('ProductKey');
    expect(firstRow).toHaveProperty('CustomerKey');

    expect(typeof firstRow.SalesAmount).toBe('number');
    expect(typeof firstRow.ProductKey).toBe('number');
    expect(typeof firstRow.DateKey).toBe('string');

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'SalesFact | take 5',
    );
  });

  test('should execute count query and return single row', async () => {
    const countResponse = {
      primaryResults: [
        {
          name: 'PrimaryResult',
          data: [{ Count: 2832193 }],
          _rows: [[2832193]],
        },
      ],
    };

    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(countResponse);

    const result = await executeQuery(mockConnection, 'SalesFact | count');

    expect(result).toBeDefined();
    expect(result.primaryResults).toBeDefined();
    expect(result.primaryResults.length).toBeGreaterThan(0);

    const primaryResult = result.primaryResults[0];
    expect(primaryResult.data.length).toBe(1);

    const countRow = primaryResult.data[0];
    expect(countRow).toHaveProperty('Count');
    expect(typeof countRow.Count).toBe('number');
    expect(countRow.Count).toBeGreaterThan(0);

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'SalesFact | count',
    );
  });

  test('should execute management command: .show tables', async () => {
    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(
      tablesListResponse,
    );

    const result = await executeQuery(mockConnection, '.show tables');

    expect(result).toBeDefined();
    expect(result.primaryResults).toBeDefined();
    expect(result.primaryResults.length).toBeGreaterThan(0);

    const primaryResult = result.primaryResults[0];
    expect(primaryResult.data.length).toBeGreaterThan(0);

    primaryResult.data.forEach((table: any) => {
      expect(table).toHaveProperty('TableName');
      expect(typeof table.TableName).toBe('string');
      expect(table.TableName.trim()).toBeTruthy();
    });

    const tableNames = primaryResult.data.map((table: any) => table.TableName);
    expect(tableNames).toContain('SalesFact');
    expect(tableNames).toContain('Products');

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      '.show tables',
    );
  });

  test('should execute aggregation query', async () => {
    const aggregationResponse = {
      primaryResults: [
        {
          name: 'PrimaryResult',
          data: [{ Count: 1547892 }],
          _rows: [[1547892]],
        },
      ],
    };

    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(
      aggregationResponse,
    );

    const result = await executeQuery(
      mockConnection,
      'SalesFact | summarize Count = count() | take 1',
    );

    expect(result).toBeDefined();
    expect(result.primaryResults).toBeDefined();
    expect(result.primaryResults.length).toBeGreaterThan(0);

    const primaryResult = result.primaryResults[0];
    expect(primaryResult.data.length).toBe(1);

    const aggregationRow = primaryResult.data[0];
    expect(aggregationRow).toHaveProperty('Count');
    expect(typeof aggregationRow.Count).toBe('number');
    expect(aggregationRow.Count).toBeGreaterThan(0);

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'SalesFact | summarize Count = count() | take 1',
    );
  });

  test('should handle queries that return no results', async () => {
    const emptyResponse = {
      primaryResults: [
        {
          name: 'PrimaryResult',
          data: [],
          _rows: [],
        },
      ],
    };

    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(emptyResponse);

    const result = await executeQuery(
      mockConnection,
      'SalesFact | where 1 == 0',
    );

    expect(result).toBeDefined();
    expect(result.primaryResults).toBeDefined();
    expect(result.primaryResults.length).toBeGreaterThan(0);

    const primaryResult = result.primaryResults[0];
    expect(primaryResult.data).toEqual([]);

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'SalesFact | where 1 == 0',
    );
  });

  test('should handle schema exploration queries', async () => {
    const schemaResponse = {
      primaryResults: [
        {
          name: 'PrimaryResult',
          data: [
            {
              ColumnName: 'SalesAmount',
              ColumnType: 'System.Double',
              ColumnOrdinal: 0,
            },
            {
              ColumnName: 'TotalCost',
              ColumnType: 'System.Double',
              ColumnOrdinal: 1,
            },
            {
              ColumnName: 'DateKey',
              ColumnType: 'System.DateTime',
              ColumnOrdinal: 2,
            },
          ],
          _rows: [
            ['SalesAmount', 0, 'System.Double', 'real'],
            ['TotalCost', 1, 'System.Double', 'real'],
            ['DateKey', 2, 'System.DateTime', 'datetime'],
          ],
        },
      ],
    };

    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(
      schemaResponse,
    );

    const result = await executeQuery(mockConnection, 'SalesFact | getschema');

    expect(result).toBeDefined();
    expect(result.primaryResults).toBeDefined();
    expect(result.primaryResults.length).toBeGreaterThan(0);

    const primaryResult = result.primaryResults[0];
    expect(primaryResult.data.length).toBeGreaterThan(0);

    primaryResult.data.forEach((column: any) => {
      expect(column).toHaveProperty('ColumnName');
      expect(column).toHaveProperty('ColumnType');
      expect(typeof column.ColumnName).toBe('string');
      expect(typeof column.ColumnType).toBe('string');
    });

    const columnNames = primaryResult.data.map((col: any) => col.ColumnName);
    expect(columnNames).toContain('SalesAmount');
    expect(columnNames).toContain('TotalCost');
    expect(columnNames).toContain('DateKey');

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'SalesFact | getschema',
    );
  });

  test('should preserve column types in query results', async () => {
    const singleRowResponse = {
      primaryResults: [
        {
          name: 'PrimaryResult',
          data: [
            queryExecutionResponses.simpleTableQuery.primaryResults[0].data[0],
          ],
          _rows: [
            queryExecutionResponses.simpleTableQuery.primaryResults[0]._rows[0],
          ],
        },
      ],
    };

    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(
      singleRowResponse,
    );

    const result = await executeQuery(mockConnection, 'SalesFact | take 1');

    expect(result).toBeDefined();
    expect(result.primaryResults).toBeDefined();
    expect(result.primaryResults.length).toBeGreaterThan(0);

    const primaryResult = result.primaryResults[0];
    expect(primaryResult.data.length).toBe(1);

    const row = primaryResult.data[0];

    expect(Object.keys(row).length).toBeGreaterThan(0);

    if (row.SalesAmount !== undefined) {
      expect(typeof row.SalesAmount).toBe('number');
    }
    if (row.ProductKey !== undefined) {
      expect(typeof row.ProductKey).toBe('number');
    }
    if (row.DateKey !== undefined) {
      expect(typeof row.DateKey).toBe('string');
    }

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'SalesFact | take 1',
    );
  });

  test('should handle connection not initialized', async () => {
    (mockConnection.isInitialized as jest.Mock).mockReturnValue(false);

    await expect(
      executeQuery(mockConnection, 'SalesFact | take 5'),
    ).rejects.toThrow('Connection not initialized');

    expect(mockConnection.executeQuery).not.toHaveBeenCalled();
  });

  test('should work with showTables function integration', async () => {
    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(
      tablesListResponse,
    );

    const tables = await showTables(mockConnection);

    expect(tables).toBeDefined();
    expect(Array.isArray(tables)).toBe(true);
    expect(tables.length).toBeGreaterThan(0);

    tables.forEach(table => {
      expect(table).toHaveProperty('TableName');
      expect(table).toHaveProperty('DatabaseName');
      expect(typeof table.TableName).toBe('string');
      expect(typeof table.DatabaseName).toBe('string');
    });

    const tableNames = tables.map(table => table.TableName);
    expect(tableNames).toContain('SalesFact');
    expect(tableNames).toContain('Products');

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      '.show tables',
    );
  });
});
