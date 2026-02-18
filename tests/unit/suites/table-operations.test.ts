import { AdxConnection } from '../../../src/providers/adx/connection.js';
import { showTable, showTables } from '../../../src/providers/adx/schema.js';
import {
  emptyTableNameError,
  nonExistentTableError,
  showTableSchemaProcessedResponse,
  showTablesProcessedResponse,
} from '../fixtures/table-operations-responses.js';

const createMockConnection = () => {
  const mockConnection = {
    isInitialized: jest.fn().mockReturnValue(true),
    getDatabase: jest.fn().mockReturnValue('ContosoSales'),
    executeQuery: jest.fn(),
  } as unknown as AdxConnection;

  return mockConnection;
};

describe('Table Operations', () => {
  let mockConnection: AdxConnection;

  beforeEach(() => {
    mockConnection = createMockConnection();
  });

  test('should list all tables in ContosoSales database', async () => {
    (mockConnection.executeQuery as jest.Mock).mockResolvedValue(
      showTablesProcessedResponse,
    );

    const tables = await showTables(mockConnection);

    expect(tables.length).toBeGreaterThan(0);
    expect(tables.length).toBe(13);

    const tableNames = tables.map(table => table.TableName);
    const expectedTables = ['SalesFact', 'Products', 'Customers'];

    const hasExpectedTable = expectedTables.some(expectedTable =>
      tableNames.includes(expectedTable),
    );
    expect(hasExpectedTable).toBe(true);

    expect(tableNames).toContain('SalesFact');
    expect(tableNames).toContain('Products');
    expect(tableNames).toContain('Customers');

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      '.show tables',
    );
  });

  test('should return specific table schema for existing table', async () => {
    (mockConnection.executeQuery as jest.Mock)
      .mockResolvedValueOnce(showTablesProcessedResponse)
      .mockResolvedValueOnce(showTableSchemaProcessedResponse);

    const tables = await showTables(mockConnection);
    expect(tables.length).toBeGreaterThan(0);
    const firstTableName = tables[0].TableName;
    expect(firstTableName).toBe('SalesFact');

    const schema = await showTable(mockConnection, firstTableName);

    expect(schema.tableName).toBe('SalesFact');
    expect(schema.databaseName).toBe('ContosoSales');
    expect(schema.columns.length).toBeGreaterThan(0);
    expect(schema.columns.length).toBe(5);

    schema.columns.forEach(column => {
      expect(column.name).toBeTruthy();
      expect(column.type).toBeTruthy();
      expect(typeof column.name).toBe('string');
      expect(typeof column.type).toBe('string');
    });

    const columnNames = schema.columns.map(col => col.name);
    expect(columnNames).toContain('SalesAmount');
    expect(columnNames).toContain('TotalCost');
    expect(columnNames).toContain('DateKey');
    expect(columnNames).toContain('ProductKey');
    expect(columnNames).toContain('CustomerKey');

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'SalesFact | getschema',
    );
  });

  test('should handle non-existent table requests gracefully', async () => {
    (mockConnection.executeQuery as jest.Mock).mockRejectedValue(
      nonExistentTableError,
    );

    await expect(
      showTable(mockConnection, 'NonExistentTable123'),
    ).rejects.toThrow(
      'Query error: Failed to get table schema: Query error: Failed to execute query: Request failed with status code 400',
    );

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'NonExistentTable123 | getschema',
    );
  });

  test('should handle empty table name', async () => {
    (mockConnection.executeQuery as jest.Mock).mockRejectedValue(
      emptyTableNameError,
    );

    await expect(showTable(mockConnection, '')).rejects.toThrow(
      'Query error: Failed to get table schema: Query error: Failed to execute query: Request failed with status code 400',
    );

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      ' | getschema',
    );
  });

  test('should validate table schema structure matches expected format', async () => {
    (mockConnection.executeQuery as jest.Mock)
      .mockResolvedValueOnce(showTablesProcessedResponse)
      .mockResolvedValueOnce(showTableSchemaProcessedResponse);

    const tables = await showTables(mockConnection);
    const tableName = tables[0].TableName;

    const schema = await showTable(mockConnection, tableName);

    schema.columns.forEach(column => {
      expect(column).toHaveProperty('name');
      expect(column).toHaveProperty('type');

      expect(column.name.trim()).toBeTruthy();
      expect(column.type.trim()).toBeTruthy();

      const validTypes = [
        'bool',
        'boolean',
        'datetime',
        'date',
        'dynamic',
        'guid',
        'uuid',
        'int',
        'long',
        'real',
        'double',
        'decimal',
        'string',
        'timespan',
      ];

      const columnType = column.type.toLowerCase();
      const isValidType = validTypes.some(validType =>
        columnType.includes(validType),
      );

      expect(isValidType).toBe(true);
    });

    const salesAmountColumn = schema.columns.find(
      col => col.name === 'SalesAmount',
    );
    expect(salesAmountColumn?.type).toBe('real');

    const dateKeyColumn = schema.columns.find(col => col.name === 'DateKey');
    expect(dateKeyColumn?.type).toBe('datetime');

    const productKeyColumn = schema.columns.find(
      col => col.name === 'ProductKey',
    );
    expect(productKeyColumn?.type).toBe('long');
  });

  test('should handle special characters in table names', async () => {
    (mockConnection.executeQuery as jest.Mock).mockRejectedValue(
      nonExistentTableError,
    );

    await expect(
      showTable(mockConnection, 'Table-With-Dashes'),
    ).rejects.toThrow(
      'Query error: Failed to get table schema: Query error: Failed to execute query: Request failed with status code 400',
    );

    expect(mockConnection.executeQuery).toHaveBeenCalledWith(
      'ContosoSales',
      'Table-With-Dashes | getschema',
    );
  });

  test('should handle connection not initialized', async () => {
    (mockConnection.isInitialized as jest.Mock).mockReturnValue(false);

    await expect(showTables(mockConnection)).rejects.toThrow(
      'Connection not initialized',
    );

    expect(mockConnection.executeQuery).not.toHaveBeenCalled();
  });

  test('should handle missing primary results in show tables response', async () => {
    (mockConnection.executeQuery as jest.Mock).mockResolvedValue({
      primaryResults: [],
      tables: [],
    });

    await expect(showTables(mockConnection)).rejects.toThrow(
      'No primary result found in show tables response',
    );
  });

  test('should handle missing primary results in show table response', async () => {
    (mockConnection.executeQuery as jest.Mock).mockResolvedValue({
      primaryResults: [],
      tables: [],
    });

    await expect(showTable(mockConnection, 'SalesFact')).rejects.toThrow(
      'No primary result found in show table response',
    );
  });
});
