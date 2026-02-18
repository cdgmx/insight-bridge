import { ConnectionError } from '../../../src/core/errors.js';
import { AdxConnection } from '../../../src/providers/adx/connection.js';
import {
  invalidClusterError,
  showFunctionsResponse,
  showTablesResponse,
} from '../fixtures/connection-responses.js';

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

describe('Connection Management Unit Tests', () => {
  let connection: AdxConnection;
  let mockClient: any;
  let mockExecute: jest.MockedFunction<any>;

  beforeAll(() => {
    jest.useFakeTimers();
  });

  afterAll(() => {
    jest.useRealTimers();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.clearAllTimers();

    const { Client } = require('azure-kusto-data');
    mockExecute = jest.fn();
    mockClient = {
      execute: mockExecute,
    };
    Client.mockImplementation(() => mockClient);

    connection = new AdxConnection({
      adxAuthMethod: 'azure-cli' as any,
      queryTimeout: 30000,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.clearAllTimers();
    jest.resetModules();
    jest.runOnlyPendingTimers();
  });

  describe('Successful Operations', () => {
    test('should connect to help.kusto.windows.net successfully', async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      const result = await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      expect(result).toEqual({
        success: true,
        cluster: 'https://help.kusto.windows.net/',
        database: 'ContosoSales',
      });

      expect(mockExecute).toHaveBeenCalledTimes(1);
      expect(mockExecute).toHaveBeenCalledWith('ContosoSales', 'print now()');

      expect(connection.isInitialized()).toBe(true);
      expect(connection.getDatabase()).toBe('ContosoSales');
    });

    test('should maintain connection state across multiple operations', async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      mockExecute.mockClear();

      mockExecute
        .mockResolvedValueOnce(showTablesResponse)
        .mockResolvedValueOnce(showFunctionsResponse);

      const tablesResult = await connection.executeQuery(
        'ContosoSales',
        '.show tables',
      );
      const functionsResult = await connection.executeQuery(
        'ContosoSales',
        '.show functions | project Name, DocString',
      );

      expect(tablesResult).toEqual(showTablesResponse);
      expect(functionsResult).toEqual(showFunctionsResponse);

      expect(connection.isInitialized()).toBe(true);
      expect(connection.getDatabase()).toBe('ContosoSales');

      expect(mockExecute).toHaveBeenCalledTimes(2);
      expect(mockExecute).toHaveBeenNthCalledWith(
        1,
        'ContosoSales',
        '.show tables',
      );
      expect(mockExecute).toHaveBeenNthCalledWith(
        2,
        'ContosoSales',
        '.show functions | project Name, DocString',
      );
    });

    test('should allow reconnection with different parameters', async () => {
      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      const firstResult = await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      expect(firstResult.success).toBe(true);
      expect(connection.getDatabase()).toBe('ContosoSales');

      mockExecute.mockClear();

      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      const secondResult = await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      expect(secondResult.success).toBe(true);
      expect(connection.getDatabase()).toBe('ContosoSales');

      expect(mockExecute).toHaveBeenCalledTimes(1);
    });
  });

  describe('Error Scenarios', () => {
    test('should handle invalid cluster URL gracefully', async () => {
      const error = new Error(invalidClusterError.message);
      error.name = invalidClusterError.name;
      mockExecute.mockRejectedValue(error);

      await expect(
        connection.initialize(
          'https://invalid-cluster.windows.net/',
          'ContosoSales',
        ),
      ).rejects.toThrow(ConnectionError);

      expect(mockExecute).toHaveBeenCalledWith('ContosoSales', 'print now()');

      expect(connection.isInitialized()).toBe(false);
    });

    test('should handle invalid database name gracefully', async () => {
      const error = new Error('Database "NonExistentDatabase" not found');
      mockExecute.mockRejectedValueOnce(error);

      await expect(
        connection.initialize(
          'https://help.kusto.windows.net/',
          'NonExistentDatabase',
        ),
      ).rejects.toThrow(ConnectionError);

      expect(mockExecute).toHaveBeenCalledTimes(1);
      expect(mockExecute).toHaveBeenCalledWith(
        'NonExistentDatabase',
        'print now()',
      );

      expect(connection.isInitialized()).toBe(false);
    });

    test('should require connection initialization for other tools', async () => {
      expect(connection.isInitialized()).toBe(false);

      await expect(
        connection.executeQuery('ContosoSales', '.show tables'),
      ).rejects.toThrow('Connection not initialized');

      expect(() => connection.getDatabase()).toThrow(ConnectionError);

      expect(mockExecute).not.toHaveBeenCalled();
    });
  });

  describe('Connection State Management', () => {
    test('should track initialization state correctly', async () => {
      expect(connection.isInitialized()).toBe(false);

      mockExecute.mockResolvedValueOnce({
        primaryResults: [{ data: [{ now: new Date().toISOString() }] }],
      });

      await connection.initialize(
        'https://help.kusto.windows.net/',
        'ContosoSales',
      );

      expect(connection.isInitialized()).toBe(true);
      expect(connection.getDatabase()).toBe('ContosoSales');
    });

    test('should handle partial initialization failure correctly', async () => {
      mockExecute.mockRejectedValueOnce(new Error('Connection failed'));

      await expect(
        connection.initialize(
          'https://help.kusto.windows.net/',
          'ContosoSales',
        ),
      ).rejects.toThrow(ConnectionError);

      expect(connection.isInitialized()).toBe(false);
    });
  });
});
