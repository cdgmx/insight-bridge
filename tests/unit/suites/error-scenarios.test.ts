import { ConnectionError } from '../../../src/core/errors.js';
import { AdxConnection } from '../../../src/providers/adx/connection.js';
import {
  authenticationError,
  emptyQueryError,
  incompleteWhereError,
  invalidFunctionError,
  invalidOperatorError,
  invalidSyntaxError,
  networkError,
  nonExistentTableError,
  timeoutError,
  whitespaceQueryError,
} from '../fixtures/error-responses.js';

jest.mock('azure-kusto-data', () => ({
  Client: jest.fn(),
  KustoConnectionStringBuilder: {
    withAzLoginIdentity: jest.fn(
      clusterUrl => `connection-string-for-${clusterUrl}`,
    ),
  },
}));

jest.mock('../../../src/providers/adx/auth.js', () => ({
  createAdxCredential: jest.fn(() => ({
    getToken: jest.fn().mockResolvedValue({
      token: 'mock-token',
      expiresOnTimestamp: Date.now() + 3600000,
    }),
  })),
}));

jest.mock('../../../src/core/utils.js', () => ({
  debugLog: jest.fn(),
  criticalLog: jest.fn(),
}));

jest.mock('@opentelemetry/api', () => ({
  SpanStatusCode: {
    OK: 1,
    ERROR: 2,
  },
  trace: {
    getTracer: jest.fn(() => ({
      startActiveSpan: jest.fn((name, fn) =>
        fn({
          setAttribute: jest.fn(),
          setStatus: jest.fn(),
          end: jest.fn(),
        }),
      ),
    })),
  },
}));

describe('Error Scenarios Unit Tests', () => {
  let connection: AdxConnection;
  let mockClient: any;
  let mockExecute: jest.MockedFunction<any>;

  beforeEach(() => {
    jest.clearAllMocks();

    const { Client } = require('azure-kusto-data');
    mockExecute = jest.fn();
    mockClient = { execute: mockExecute };
    Client.mockImplementation(() => mockClient);

    connection = new AdxConnection({
      adxAuthMethod: 'azure-cli' as any,
      queryTimeout: 30000,
    });
  });

  describe('Query Execution Errors', () => {
    beforeEach(async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      mockExecute.mockClear();
    });

    test('should handle invalid KQL syntax gracefully', async () => {
      mockExecute.mockRejectedValueOnce(invalidSyntaxError);

      await expect(
        connection.executeQuery(
          'ContosoSales',
          'invalid_syntax_here | this_is_not_kql',
        ),
      ).rejects.toThrow('Syntax error');

      expect(mockExecute).toHaveBeenCalledWith(
        'ContosoSales',
        'invalid_syntax_here | this_is_not_kql',
      );
    });

    test('should handle queries to non-existent tables', async () => {
      mockExecute.mockRejectedValueOnce(nonExistentTableError);

      await expect(
        connection.executeQuery('ContosoSales', 'NonExistentTable123 | take 1'),
      ).rejects.toThrow('could not be resolved to a table');

      expect(mockExecute).toHaveBeenCalledWith(
        'ContosoSales',
        'NonExistentTable123 | take 1',
      );
    });

    test('should handle empty queries', async () => {
      mockExecute.mockRejectedValueOnce(emptyQueryError);

      await expect(connection.executeQuery('ContosoSales', '')).rejects.toThrow(
        'Query is empty',
      );

      expect(mockExecute).toHaveBeenCalledWith('ContosoSales', '');
    });

    test('should handle whitespace-only queries', async () => {
      mockExecute.mockRejectedValueOnce(whitespaceQueryError);

      await expect(
        connection.executeQuery('ContosoSales', '   \n\t   '),
      ).rejects.toThrow('Query is empty');

      expect(mockExecute).toHaveBeenCalledWith('ContosoSales', '   \n\t   ');
    });

    test('should handle queries with syntax errors in functions', async () => {
      mockExecute.mockRejectedValueOnce(invalidFunctionError);

      await expect(
        connection.executeQuery(
          'ContosoSales',
          'SalesOrders | extend invalid_function()',
        ),
      ).rejects.toThrow('could not be resolved to a function call');

      expect(mockExecute).toHaveBeenCalledWith(
        'ContosoSales',
        'SalesOrders | extend invalid_function()',
      );
    });

    test('should handle incomplete where clauses', async () => {
      mockExecute.mockRejectedValueOnce(incompleteWhereError);

      await expect(
        connection.executeQuery('ContosoSales', 'SalesOrders | where'),
      ).rejects.toThrow('Incomplete query');

      expect(mockExecute).toHaveBeenCalledWith(
        'ContosoSales',
        'SalesOrders | where',
      );
    });

    test('should handle invalid operators', async () => {
      mockExecute.mockRejectedValueOnce(invalidOperatorError);

      await expect(
        connection.executeQuery(
          'ContosoSales',
          'SalesOrders | invalid_operator',
        ),
      ).rejects.toThrow('Query could not be parsed');

      expect(mockExecute).toHaveBeenCalledWith(
        'ContosoSales',
        'SalesOrders | invalid_operator',
      );
    });

    test('should handle large result sets with limits appropriately', async () => {
      const mockResult = {
        primaryResults: [
          {
            data: [
              { i: 1, data: 'large_data_1' },
              { i: 2, data: 'large_data_2' },
            ],
            _rows: [
              [1, 'large_data_1'],
              [2, 'large_data_2'],
            ],
          },
        ],
      };
      mockExecute.mockResolvedValueOnce(mockResult);

      const result = await connection.executeQuery(
        'ContosoSales',
        `
        range i from 1 to 100000 step 1
        | extend data = strcat("large_data_", i, "_", rand())
        | take 2
      `,
      );

      expect(result.primaryResults[0]._rows.length).toBe(2);
      expect(mockExecute).toHaveBeenCalledWith(
        'ContosoSales',
        expect.stringContaining('range i from 1 to 100000'),
      );
    });

    test('should provide meaningful error messages', async () => {
      const errorScenarios = [
        {
          error: nonExistentTableError,
          query: 'NonExistentTable | take 1',
          expectedMessage: 'could not be resolved to a table',
        },
        {
          error: invalidOperatorError,
          query: 'SalesOrders | invalid_operator',
          expectedMessage: 'Query could not be parsed',
        },
        {
          error: incompleteWhereError,
          query: 'SalesOrders | where',
          expectedMessage: 'Incomplete query',
        },
      ];

      for (const scenario of errorScenarios) {
        mockExecute.mockRejectedValueOnce(scenario.error);

        try {
          await connection.executeQuery('ContosoSales', scenario.query);
          fail('Should have thrown error');
        } catch (error: any) {
          expect(error.message).toContain(scenario.expectedMessage);
          expect(error.message.length).toBeGreaterThan(10);

          expect(error.message).not.toContain('stack trace');
          expect(error.message).not.toContain('internal error');
        }
      }
    });
  });

  describe('Connection Errors', () => {
    test('should handle authentication failures', async () => {
      mockExecute.mockRejectedValueOnce(authenticationError);

      await expect(
        connection.initialize(
          'https://invalid-cluster-12345.windows.net/',
          'ContosoSales',
        ),
      ).rejects.toThrow('ENOTFOUND');

      expect(mockExecute).toHaveBeenCalledWith('ContosoSales', 'print now()');
    });

    test('should handle database connection errors', async () => {
      const error = new Error('Database "NonExistentDatabase123" not found');
      mockExecute.mockRejectedValueOnce(error);

      await expect(
        connection.initialize(
          'https://help.kusto.windows.net/',
          'NonExistentDatabase123',
        ),
      ).rejects.toThrow(ConnectionError);

      expect(mockExecute).toHaveBeenCalledWith(
        'NonExistentDatabase123',
        'print now()',
      );
    });

    test('should handle connection not initialized errors', async () => {
      expect(connection.isInitialized()).toBe(false);

      await expect(
        connection.executeQuery('ContosoSales', '.show tables'),
      ).rejects.toThrow('Connection not initialized');

      expect(() => connection.getDatabase()).toThrow(ConnectionError);

      expect(mockExecute).not.toHaveBeenCalled();
    });

    test('should handle network errors gracefully', async () => {
      mockExecute.mockRejectedValueOnce(networkError);

      await expect(
        connection.initialize(
          'https://help.kusto.windows.net/',
          'ContosoSales',
        ),
      ).rejects.toThrow('Network error');

      expect(mockExecute).toHaveBeenCalledWith('ContosoSales', 'print now()');
    });
  });

  describe('Timeout Scenarios', () => {
    test('should handle query timeouts gracefully', async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      mockExecute.mockClear();

      mockExecute.mockRejectedValueOnce(timeoutError);

      await expect(
        connection.executeQuery(
          'ContosoSales',
          `
          range i from 1 to 1000000 step 1
          | extend data = strcat("row", i)
          | summarize count() by data
          | take 1000000
        `,
        ),
      ).rejects.toThrow('timeout');

      expect(mockExecute).toHaveBeenCalled();
    });

    test('should handle slow queries with configured timeout', async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      mockExecute.mockClear();

      mockExecute.mockImplementation(
        () =>
          new Promise((_, reject) => {
            setTimeout(() => reject(timeoutError), 100);
          }),
      );

      await expect(
        connection.executeQuery('ContosoSales', 'SlowQuery | take 1000000'),
      ).rejects.toThrow('timeout');
    });
  });

  describe('Parameter Validation Errors', () => {
    test('should validate required parameters', async () => {
      mockExecute.mockRejectedValueOnce(new Error('Invalid cluster URL'));

      await expect(connection.initialize('', 'ContosoSales')).rejects.toThrow();

      mockExecute.mockClear();

      mockExecute.mockRejectedValueOnce(new Error('Database "" was not found'));

      await expect(
        connection.initialize('https://help.kusto.windows.net/', ''),
      ).rejects.toThrow(ConnectionError);

      expect(mockExecute).toHaveBeenCalledWith('', 'print now()');
    });

    test('should handle invalid parameter types gracefully', async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      mockExecute.mockClear();

      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [], _rows: [] }],
        tables: [],
      });

      const result = await connection.executeQuery(
        'ContosoSales',
        'SalesOrders | take 5',
      );

      expect(mockExecute).toHaveBeenCalled();
      expect(result.primaryResults[0]._rows).toHaveLength(0);
    });
  });

  describe('Error Recovery', () => {
    test('should allow retry after transient errors', async () => {
      mockExecute.mockRejectedValueOnce(networkError);

      await expect(
        connection.initialize(
          'https://help.kusto.windows.net/',
          'ContosoSales',
        ),
      ).rejects.toThrow('Network error');

      mockExecute.mockClear();

      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      const result = await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      expect(result.success).toBe(true);
      expect(connection.isInitialized()).toBe(true);
    });

    test('should maintain error state correctly', async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      expect(connection.isInitialized()).toBe(true);

      mockExecute.mockClear();

      mockExecute.mockRejectedValueOnce(invalidSyntaxError);

      await expect(
        connection.executeQuery('ContosoSales', 'invalid query'),
      ).rejects.toThrow();

      expect(connection.isInitialized()).toBe(true);

      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ rows: [['data']] }],
      });

      const result = await connection.executeQuery(
        'ContosoSales',
        '.show tables',
      );
      expect(result).toBeDefined();
    });
  });
});
