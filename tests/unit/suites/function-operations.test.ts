import { jest } from '@jest/globals';
import { QueryError } from '../../../src/core/errors.js';
import { AdxConnection } from '../../../src/providers/adx/connection.js';
import { showFunction } from '../../../src/providers/adx/index.js';
import { showFunctions } from '../../../src/providers/adx/schema.js';
import {
  emptyFunctionListResponse,
  emptyFunctionNameError,
  functionDetailsResponse,
  functionListResponse,
  nonExistentFunctionError,
} from '../fixtures/function-operations-responses.js';
import { createMockError } from '../setup.js';

const mockExecuteQuery = jest.fn<any, any>();

jest.mock('../../../src/providers/adx/connection.js', () => ({
  AdxConnection: jest.fn().mockImplementation(() => ({
    executeQuery: mockExecuteQuery,
    isInitialized: jest.fn(() => true),
    getDatabase: jest.fn(() => 'ContosoSales'),
  })),
}));

describe('Function Operations Unit Tests', () => {
  let connection: AdxConnection;

  beforeEach(() => {
    jest.clearAllMocks();
    connection = new AdxConnection({
      adxAuthMethod: 'azure-cli' as any,
      queryTimeout: 30000,
    });
  });

  describe('show-functions tool', () => {
    test('should list available functions in database', async () => {
      mockExecuteQuery.mockResolvedValue(functionListResponse);

      const result = await showFunctions(connection);

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(15);

      result.forEach((func: any) => {
        expect(func).toHaveProperty('Name');
        expect(typeof func.Name).toBe('string');
        expect(func.Name.trim()).toBeTruthy();
      });

      expect(mockExecuteQuery).toHaveBeenCalledWith(
        'ContosoSales',
        '.show functions | project Name, DocString',
      );
    });

    test('should return consistent results for repeated function list calls', async () => {
      mockExecuteQuery.mockResolvedValue(functionListResponse);

      const firstResult = await showFunctions(connection);
      const secondResult = await showFunctions(connection);

      expect(firstResult).toEqual(secondResult);
      expect(mockExecuteQuery).toHaveBeenCalledTimes(2);
    });

    test('should return proper function metadata', async () => {
      mockExecuteQuery.mockResolvedValue(functionListResponse);

      const result = await showFunctions(connection);

      result.forEach((func: any) => {
        expect(func).toHaveProperty('Name');
        expect(typeof func.Name).toBe('string');

        expect(func.Name).toMatch(/^[a-zA-Z_][a-zA-Z0-9_]*$/);
      });
    });

    test('should handle empty function list', async () => {
      mockExecuteQuery.mockResolvedValue(emptyFunctionListResponse);

      const result = await showFunctions(connection);

      expect(Array.isArray(result)).toBe(true);
      expect(result).toHaveLength(0);
    });

    test('should handle query execution errors', async () => {
      mockExecuteQuery.mockRejectedValue(new Error('Failed to execute query'));

      await expect(showFunctions(connection)).rejects.toThrow(QueryError);
    });
  });

  describe('show-function tool', () => {
    test('should get function details with parameters and code', async () => {
      mockExecuteQuery.mockResolvedValue(functionDetailsResponse);

      const result = await showFunction(connection, 'SalesWithParams');

      expect(result.Body).toBeTruthy();
      expect(typeof result.Body).toBe('string');
      expect(result.Body.trim()).toBeTruthy();

      expect(result.Body.length).toBeGreaterThan(0);

      expect(result.Name).toBe('SalesWithParams');
      expect(result.Parameters).toBeTruthy();

      expect(mockExecuteQuery).toHaveBeenCalledWith(
        'ContosoSales',
        '.show function SalesWithParams',
      );
    });

    test('should handle non-existent function requests gracefully', async () => {
      mockExecuteQuery.mockRejectedValue(nonExistentFunctionError);

      await expect(
        showFunction(connection, 'NonExistentFunction123'),
      ).rejects.toThrow(QueryError);

      expect(mockExecuteQuery).toHaveBeenCalledWith(
        'ContosoSales',
        '.show function NonExistentFunction123',
      );
    });

    test('should handle empty function name', async () => {
      mockExecuteQuery.mockRejectedValue(emptyFunctionNameError);

      await expect(showFunction(connection, '')).rejects.toThrow(
        QueryError,
      );

      expect(mockExecuteQuery).toHaveBeenCalledWith(
        'ContosoSales',
        '.show function ',
      );
    });

    test('should return consistent function details for repeated calls', async () => {
      mockExecuteQuery.mockResolvedValue(functionDetailsResponse);

      const firstResult = await showFunction(connection, 'SalesWithParams');
      const secondResult = await showFunction(connection, 'SalesWithParams');

      expect(firstResult).toEqual(secondResult);
      expect(mockExecuteQuery).toHaveBeenCalledTimes(2);
    });

    test('should validate function body contains valid KQL', async () => {
      mockExecuteQuery.mockResolvedValue(functionDetailsResponse);

      const result = await showFunction(connection, 'SalesWithParams');

      const body = result.Body.toLowerCase();

      expect(body.length).toBeGreaterThan(10);

      const commonKqlPatterns = [
        'let',
        'datatable',
        'extend',
        'project',
        'where',
        'summarize',
        'join',
        'union',
        'take',
        'top',
        'sort',
        'order',
        '|',
      ];

      const hasKqlPattern = commonKqlPatterns.some(pattern =>
        body.includes(pattern),
      );

      if (body.trim().length > 0) {
        expect(hasKqlPattern).toBe(true);
      }
    });

    test('should handle functions with special characters in names', async () => {
      mockExecuteQuery.mockRejectedValue(
        createMockError('Function not found', 'NotFound'),
      );

      await expect(
        showFunction(connection, 'Function-With-Dashes'),
      ).rejects.toThrow();

      expect(mockExecuteQuery).toHaveBeenCalledWith(
        'ContosoSales',
        '.show function Function-With-Dashes',
      );
    });

    test('should handle case-sensitive function names correctly', async () => {
      mockExecuteQuery.mockResolvedValueOnce(functionDetailsResponse);

      const correctCaseResult = await showFunction(
        connection,
        'SalesWithParams',
      );

      expect(correctCaseResult.Name).toBe('SalesWithParams');

      mockExecuteQuery.mockRejectedValueOnce(
        createMockError('Function not found', 'NotFound'),
      );

      await expect(
        showFunction(connection, 'saleswithparams'),
      ).rejects.toThrow();
    });

    test('should return complete function details structure', async () => {
      mockExecuteQuery.mockResolvedValue(functionDetailsResponse);

      const result = await showFunction(connection, 'SalesWithParams');

      expect(result).toHaveProperty('Name');
      expect(result).toHaveProperty('Parameters');
      expect(result).toHaveProperty('Body');
      expect(result).toHaveProperty('Folder');
      expect(result).toHaveProperty('DocString');

      expect(result.Name).toBe('SalesWithParams');
      expect(result.Parameters).toBe(
        '(Countries:dynamic, States:dynamic, Cities:dynamic, Colors:dynamic, ClassNames:dynamic)',
      );
      expect(result.DocString).toBe('Query from SalesTable with parameters');
      expect(result.Folder).toBe('');
    });
  });

  describe('Integration scenarios', () => {
    test('should handle function metadata workflow', async () => {
      mockExecuteQuery.mockResolvedValueOnce(functionListResponse);

      const functions = await showFunctions(connection);
      expect(functions.length).toBeGreaterThan(0);

      const functionName = functions[0].Name;
      mockExecuteQuery.mockResolvedValueOnce(functionDetailsResponse);

      const details = await showFunction(connection, functionName);
      expect(details.Name).toBe(functionName);
      expect(details.Body).toBeTruthy();
    });

    test('should validate function naming conventions', async () => {
      mockExecuteQuery.mockResolvedValue(functionListResponse);

      const functions = await showFunctions(connection);

      functions.forEach((func: any) => {
        expect(func.Name).toMatch(/^[a-zA-Z_][a-zA-Z0-9_]*$/);
        expect(func.Name.trim()).toBeTruthy();
      });
    });

    test('should handle error scenarios gracefully', async () => {
      const errorScenarios = [
        { functionName: '', expectedError: QueryError },
        { functionName: 'NonExistent', expectedError: QueryError },
        { functionName: '123InvalidName', expectedError: QueryError },
      ];

      for (const scenario of errorScenarios) {
        mockExecuteQuery.mockRejectedValueOnce(
          createMockError('Query failed', 'QueryError'),
        );

        await expect(
          showFunction(connection, scenario.functionName),
        ).rejects.toThrow(scenario.expectedError);
      }
    });
  });
});
