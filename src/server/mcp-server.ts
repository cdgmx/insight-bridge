import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ListPromptsResult,
  GetPromptResult,
} from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { formatInsightBridgeError, isInsightBridgeError } from '../core/errors.js';
import { criticalLog, debugLog } from '../core/utils.js';
import { AdxProvider } from '../providers/adx/provider.js';
import { PromptManager } from '../prompts/index.js';
import { InsightBridgeConfig, validateConfig } from '../config/config.js';
import { limitResponseSize } from '../core/result-limiter.js';
import { formatQueryResult, QueryResult as MarkdownQueryResult } from '../output/markdown.js';
import { ConnectionHandle } from '../providers/types.js';

const InitializeConnectionSchema = z.object({
  cluster_url: z.string().describe('The URL of the Kusto cluster'),
  database: z.string().describe('The database to connect to'),
});

const ShowTablesSchema = z.object({});
const ShowFunctionsSchema = z.object({});

const ShowTableSchema = z.object({
  tableName: z.string().describe('The name of the table to get the schema for'),
});

const ExecuteQuerySchema = z.object({
  query: z.string().describe('The query to execute'),
  limit: z
    .number()
    .optional()
    .default(20)
    .describe('Maximum number of rows to return (default: 20)'),
});

const ShowFunctionSchema = z.object({
  functionName: z
    .string()
    .describe('The name of the function to get details for'),
});

const TOOL_MAPPING: Record<string, { newName: string; deprecated: boolean }> = {
  'initialize-connection': { newName: 'connect', deprecated: true },
  connect: { newName: 'connect', deprecated: false },
  'show-tables': { newName: 'list-tables', deprecated: true },
  'list-tables': { newName: 'list-tables', deprecated: false },
  'show-table': { newName: 'describe-table', deprecated: true },
  'describe-table': { newName: 'describe-table', deprecated: false },
  'execute-query': { newName: 'run-query', deprecated: true },
  'run-query': { newName: 'run-query', deprecated: false },
  'show-functions': { newName: 'list-functions', deprecated: true },
  'list-functions': { newName: 'list-functions', deprecated: false },
  'show-function': { newName: 'describe-function', deprecated: true },
  'describe-function': { newName: 'describe-function', deprecated: false },
};

export function createInsightBridgeServer(config: InsightBridgeConfig): Server {
  const validatedConfig = validateConfig(config);

  const server = new Server(
    {
      name: 'insightbridge',
      version: '2.0.0',
    },
    {
      capabilities: {
        tools: {},
        ...(validatedConfig.enablePrompts && { prompts: {} }),
      },
    },
  );

  let connection: ConnectionHandle | null = null;
  let adxProvider: AdxProvider | null = null;

  const promptManager = validatedConfig.enablePrompts
    ? new PromptManager()
    : null;

  async function tryAutoConnect(): Promise<void> {
    if (!validatedConfig.adxClusterUrl || !validatedConfig.defaultDatabase) {
      debugLog(
        'Auto-connection skipped: missing cluster URL or database configuration',
      );
      return;
    }

    try {
      debugLog(
        `Attempting auto-connection to ${validatedConfig.adxClusterUrl} -> ${validatedConfig.defaultDatabase}`,
      );

      adxProvider = new AdxProvider(validatedConfig);

      const result = await adxProvider.connect({
        clusterUrl: validatedConfig.adxClusterUrl,
        database: validatedConfig.defaultDatabase,
        authMethod: validatedConfig.adxAuthMethod,
      });

      connection = result;
      criticalLog(
        `Auto-connection successful: ${result.clusterUrl} -> ${result.database}`,
      );
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      criticalLog(
        `Auto-connection failed: ${errorMessage}. Manual connection will be required.`,
      );
    }
  }

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    return {
      tools: [
        {
          name: 'connect',
          description: 'Creates connection to an ADX cluster',
          inputSchema: z.toJSONSchema(InitializeConnectionSchema),
        },
        {
          name: 'initialize-connection',
          description: '[DEPRECATED: Use connect] Creates connection to an ADX cluster',
          inputSchema: z.toJSONSchema(InitializeConnectionSchema),
        },
        {
          name: 'list-tables',
          description: 'List tables in the current database',
          inputSchema: z.toJSONSchema(ShowTablesSchema),
        },
        {
          name: 'show-tables',
          description: '[DEPRECATED: Use list-tables] List tables in the current database',
          inputSchema: z.toJSONSchema(ShowTablesSchema),
        },
        {
          name: 'describe-table',
          description: 'Show the table schema columns',
          inputSchema: z.toJSONSchema(ShowTableSchema),
        },
        {
          name: 'show-table',
          description: '[DEPRECATED: Use describe-table] Show the table schema columns',
          inputSchema: z.toJSONSchema(ShowTableSchema),
        },
        {
          name: 'run-query',
          description:
            'Runs KQL queries and returns results. By default, limits results to 20 rows to prevent context overflow. Use the "limit" parameter to specify a different maximum. If results are marked as partial, consider revising your query to use aggregations, filters, or summarizations.',
          inputSchema: z.toJSONSchema(ExecuteQuerySchema),
        },
        {
          name: 'execute-query',
          description:
            '[DEPRECATED: Use run-query] Runs KQL queries and returns results.',
          inputSchema: z.toJSONSchema(ExecuteQuerySchema),
        },
        {
          name: 'list-functions',
          description: 'List functions in the current database',
          inputSchema: z.toJSONSchema(ShowFunctionsSchema),
        },
        {
          name: 'show-functions',
          description: '[DEPRECATED: Use list-functions] List functions in the current database',
          inputSchema: z.toJSONSchema(ShowFunctionsSchema),
        },
        {
          name: 'describe-function',
          description:
            'Show details of a specific function, including its code and parameters',
          inputSchema: z.toJSONSchema(ShowFunctionSchema),
        },
        {
          name: 'show-function',
          description: '[DEPRECATED: Use describe-function] Show details of a specific function',
          inputSchema: z.toJSONSchema(ShowFunctionSchema),
        },
      ],
    };
  });

  server.setRequestHandler(ListPromptsRequestSchema, async request => {
    if (!validatedConfig.enablePrompts || !promptManager) {
      throw new McpError(ErrorCode.MethodNotFound, 'Prompts are disabled');
    }

    try {
      const cursor = request.params?.cursor;
      const result = promptManager.listPrompts(cursor);
      return result;
    } catch (error) {
      criticalLog(`Error listing prompts: ${error}`);
      throw new McpError(
        ErrorCode.InternalError,
        `Failed to list prompts: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });

  server.setRequestHandler(GetPromptRequestSchema, async request => {
    if (!validatedConfig.enablePrompts || !promptManager) {
      throw new McpError(ErrorCode.MethodNotFound, 'Prompts are disabled');
    }

    try {
      const name = request.params.name;
      const arguments_ = request.params.arguments || {};
      const result = promptManager.getPrompt(name, arguments_);
      return result;
    } catch (error) {
      criticalLog(`Error getting prompt: ${error}`);

      if (error instanceof Error && error.message.includes('not found')) {
        throw new McpError(ErrorCode.InvalidParams, error.message);
      }

      throw new McpError(
        ErrorCode.InternalError,
        `Failed to get prompt: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });

  server.setRequestHandler(CallToolRequestSchema, async request => {
    try {
      if (!request.params.arguments) {
        throw new McpError(ErrorCode.InvalidParams, 'Arguments are required');
      }

      const toolName = request.params.name;
      const mapping = TOOL_MAPPING[toolName];

      if (!mapping) {
        throw new McpError(
          ErrorCode.MethodNotFound,
          `Unknown tool: ${toolName}`,
        );
      }

      if (mapping.deprecated) {
        debugLog(`Tool "${toolName}" is deprecated, use "${mapping.newName}" instead`);
      }

      switch (mapping.newName) {
        case 'connect': {
          const args = InitializeConnectionSchema.parse(
            request.params.arguments,
          );

          adxProvider = new AdxProvider(validatedConfig);

          const result = await adxProvider.connect({
            clusterUrl: args.cluster_url,
            database: args.database,
            authMethod: validatedConfig.adxAuthMethod,
          });

          connection = result;
          return {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          };
        }

        case 'list-tables': {
          ShowTablesSchema.parse(request.params.arguments);

          if (!connection || !adxProvider) {
            throw new McpError(
              ErrorCode.InvalidRequest,
              'Connection not initialized. Please call connect first.',
            );
          }

          const result = await adxProvider.listTables(connection, {});
          return {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          };
        }

        case 'describe-table': {
          const args = ShowTableSchema.parse(request.params.arguments);

          if (!connection || !adxProvider) {
            throw new McpError(
              ErrorCode.InvalidRequest,
              'Connection not initialized. Please call connect first.',
            );
          }

          const result = await adxProvider.describeTable(connection, {
            tableName: args.tableName,
          });
          return {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          };
        }

        case 'list-functions': {
          ShowFunctionsSchema.parse(request.params.arguments);

          if (!connection || !adxProvider) {
            throw new McpError(
              ErrorCode.InvalidRequest,
              'Connection not initialized. Please call connect first.',
            );
          }

          const result = await adxProvider.listFunctions(connection, {});
          return {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          };
        }

        case 'describe-function': {
          const args = ShowFunctionSchema.parse(request.params.arguments);

          if (!connection || !adxProvider) {
            throw new McpError(
              ErrorCode.InvalidRequest,
              'Connection not initialized. Please call connect first.',
            );
          }

          const result = await adxProvider.describeFunction(connection, {
            functionName: args.functionName,
          });
          return {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          };
        }

        case 'run-query': {
          const args = ExecuteQuerySchema.parse(request.params.arguments);

          if (!connection || !adxProvider) {
            throw new McpError(
              ErrorCode.InvalidRequest,
              'Connection not initialized. Please call connect first.',
            );
          }

          const requestedLimit = args.limit || 20;
          const globalCharLimit = validatedConfig.maxResponseLength || 12000;
          const minRows = validatedConfig.minRowsInResponse || 1;

          const rawResult = await adxProvider.runQuery(connection, {
            query: args.query,
            limit: requestedLimit,
          });

          const hasMoreDataAvailable = rawResult.data.length > requestedLimit;
          const availableData = hasMoreDataAvailable
            ? rawResult.data.slice(0, requestedLimit)
            : rawResult.data;

          const baseResponse: MarkdownQueryResult = {
            name: rawResult.name,
            data: availableData,
            metadata: {
              rowCount: 0,
              isPartial:
                hasMoreDataAvailable || availableData.length > requestedLimit,
              requestedLimit,
              hasMoreResults:
                hasMoreDataAvailable || availableData.length > requestedLimit,
              ...(rawResult.queryStatistics && {
                queryStatistics: rawResult.queryStatistics,
              }),
            },
            message: undefined,
          };

          const responseFormat = validatedConfig.responseFormat || 'json';

          const limitResult = limitResponseSize(baseResponse, {
            maxLength: globalCharLimit,
            minRows: minRows,
            format: responseFormat,
            formatOptions: {
              maxColumnWidth: validatedConfig.markdownMaxCellLength,
              showMetadata: true,
            },
          });

          debugLog(`Using ${responseFormat} response format`);
          debugLog(
            `Global response limiting: ${
              limitResult.wasReduced ? 'Applied' : 'Not needed'
            }`,
          );
          debugLog(
            `Optimal row count: ${limitResult.optimalRowCount} / ${limitResult.originalRowCount}`,
          );
          debugLog(
            `Final response size: ${limitResult.finalCharCount} / ${globalCharLimit} chars`,
          );

          return {
            content: [
              {
                type: 'text',
                text: limitResult.content,
              },
            ],
          };
        }

        default:
          throw new McpError(
            ErrorCode.MethodNotFound,
            `Unknown tool: ${toolName}`,
          );
      }
    } catch (error) {
      criticalLog(`Error handling tool call: ${error}`);

      let errorMessage: string;

      if (error instanceof McpError) {
        errorMessage = `MCP Error: ${error.message}`;
      } else if (isInsightBridgeError(error)) {
        errorMessage = formatInsightBridgeError(error);
      } else {
        errorMessage = `Error: ${
          error instanceof Error ? error.message : String(error)
        }`;
      }

      return {
        content: [{ type: 'text', text: errorMessage }],
        isError: true,
      };
    }
  });

  tryAutoConnect().catch(error => {
    criticalLog(
      `Unexpected error in auto-connection: ${error instanceof Error ? error.message : String(error)}`,
    );
  });

  return server;
}
