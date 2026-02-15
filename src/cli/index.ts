#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import {
  BatchSpanProcessor,
  NodeTracerProvider,
} from '@opentelemetry/sdk-trace-node';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';
import { criticalLog, debugLog } from '../core/utils.js';
import { createInsightBridgeServer } from '../server/mcp-server.js';
import {
  AdxAuthMethod,
  InsightBridgeConfig,
  ResponseFormat,
} from '../config/config.js';

const spanProcessors: BatchSpanProcessor[] = [];

if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  const exporter = new OTLPTraceExporter({
    url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT,
  });

  spanProcessors.push(new BatchSpanProcessor(exporter));
  debugLog(
    `OpenTelemetry exporter configured with endpoint: ${process.env.OTEL_EXPORTER_OTLP_ENDPOINT}`,
  );
} else {
  debugLog('OpenTelemetry exporter not configured, skipping');
}

const provider = new NodeTracerProvider({
  resource: resourceFromAttributes({
    [ATTR_SERVICE_NAME]: 'insightbridge',
  }),
  spanProcessors,
});

provider.register();

debugLog('InsightBridge MCP Server - Starting up');

function getEnvVar(newName: string, oldName: string): string | undefined {
  const newVal = process.env[newName];
  if (newVal !== undefined && newVal.trim() !== '') {
    return newVal.trim();
  }
  const oldVal = process.env[oldName];
  if (oldVal !== undefined && oldVal.trim() !== '') {
    debugLog(`Environment variable ${oldName} is deprecated, use ${newName} instead`);
    return oldVal.trim();
  }
  return undefined;
}

let adxAuthMethod = AdxAuthMethod.AzureIdentity;
criticalLog('Using Azure Identity authentication by default');

const authMethodEnv = getEnvVar('INSIGHTBRIDGE_ADX_AUTH_METHOD', 'KUSTO_AUTH_METHOD');
if (authMethodEnv) {
  const method = authMethodEnv.toLowerCase();

  if (method === 'azure-identity') {
    adxAuthMethod = AdxAuthMethod.AzureIdentity;
    criticalLog('Using Azure Identity authentication');
  } else if (method === 'azure-cli') {
    adxAuthMethod = AdxAuthMethod.AzureCli;
    criticalLog('Using Azure CLI authentication');
  } else {
    criticalLog(
      `Unknown authentication method: ${method}, falling back to Azure Identity`,
    );
  }
}

let responseFormat = ResponseFormat.Json;
const responseFormatEnv = getEnvVar('INSIGHTBRIDGE_RESPONSE_FORMAT', 'KUSTO_RESPONSE_FORMAT');
if (responseFormatEnv) {
  const format = responseFormatEnv.toLowerCase();
  if (format === 'json') {
    responseFormat = ResponseFormat.Json;
    criticalLog('Using JSON response format');
  } else if (format === 'markdown') {
    responseFormat = ResponseFormat.Markdown;
    criticalLog('Using Markdown response format');
  } else {
    criticalLog(`Unknown response format: ${format}, falling back to JSON`);
  }
}

let enableQueryStatistics = false;
const queryStatsEnv = getEnvVar('INSIGHTBRIDGE_ENABLE_QUERY_STATISTICS', 'KUSTO_ENABLE_QUERY_STATISTICS');
if (queryStatsEnv) {
  const value = queryStatsEnv.toLowerCase();
  enableQueryStatistics = value === 'true' || value === '1' || value === 'yes';
  if (enableQueryStatistics) {
    criticalLog('Query statistics extraction enabled');
  } else {
    criticalLog('Query statistics extraction disabled');
  }
} else {
  criticalLog('Query statistics extraction disabled by default');
}

let enablePrompts = true;
const promptsEnv = getEnvVar('INSIGHTBRIDGE_ENABLE_PROMPTS', 'KUSTO_ENABLE_PROMPTS');
if (promptsEnv) {
  const value = promptsEnv.toLowerCase();
  enablePrompts = value === 'true' || value === '1' || value === 'yes';
  if (enablePrompts) {
    criticalLog('MCP prompts enabled');
  } else {
    criticalLog('MCP prompts disabled');
  }
} else {
  criticalLog('MCP prompts enabled by default');
}

function parseIntEnv(newName: string, oldName: string): number | undefined {
  const val = getEnvVar(newName, oldName);
  if (val) {
    return parseInt(val, 10);
  }
  return undefined;
}

const config: InsightBridgeConfig = {
  adxAuthMethod: adxAuthMethod,
  queryTimeout: parseIntEnv('INSIGHTBRIDGE_QUERY_TIMEOUT_MS', 'KUSTO_QUERY_TIMEOUT'),
  responseFormat: responseFormat,
  markdownMaxCellLength: parseIntEnv('INSIGHTBRIDGE_MARKDOWN_MAX_CELL_LENGTH', 'KUSTO_MARKDOWN_MAX_CELL_LENGTH'),
  maxResponseLength: parseIntEnv('INSIGHTBRIDGE_MAX_ROWS', 'KUSTO_MAX_RESPONSE_LENGTH'),
  minRowsInResponse: parseIntEnv('INSIGHTBRIDGE_MIN_RESPONSE_ROWS', 'KUSTO_MIN_RESPONSE_ROWS'),
  adxClusterUrl: getEnvVar('INSIGHTBRIDGE_ADX_CLUSTER_URL', 'KUSTO_CLUSTER_URL'),
  defaultDatabase: getEnvVar('INSIGHTBRIDGE_DEFAULT_DATABASE', 'KUSTO_DEFAULT_DATABASE'),
  enableQueryStatistics: enableQueryStatistics,
  enablePrompts: enablePrompts,
};

if (config.adxClusterUrl && config.defaultDatabase) {
  criticalLog(
    `Auto-connection configured: ${config.adxClusterUrl} -> ${config.defaultDatabase}`,
  );
} else if (config.adxClusterUrl || config.defaultDatabase) {
  criticalLog(
    'Partial auto-connection configuration detected (both INSIGHTBRIDGE_ADX_CLUSTER_URL and INSIGHTBRIDGE_DEFAULT_DATABASE required)',
  );
} else {
  criticalLog(
    'No auto-connection configuration detected, manual connection required',
  );
}

const server = createInsightBridgeServer(config);

async function runServer() {
  const transport = new StdioServerTransport();
  await server.connect(transport);

  criticalLog('InsightBridge MCP Server running on stdio');
}

runServer().catch(error => {
  criticalLog(
    `Fatal error in main(): ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exit(1);
});

process.on('SIGINT', () => {
  criticalLog('Received SIGINT, shutting down');
  process.exit(0);
});

process.on('SIGTERM', () => {
  criticalLog('Received SIGTERM, shutting down');
  process.exit(0);
});

process.on('uncaughtException', error => {
  criticalLog(`Uncaught exception: ${error.message}`);
  criticalLog(error.stack || 'No stack trace available');
  process.exit(1);
});

process.on('unhandledRejection', reason => {
  criticalLog(
    `Unhandled promise rejection: ${
      reason instanceof Error ? reason.message : String(reason)
    }`,
  );
  process.exit(1);
});
