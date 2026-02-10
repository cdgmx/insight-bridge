export enum AdxAuthMethod {
  AzureCli = 'azure-cli',
  AzureIdentity = 'azure-identity',
}

export enum ResponseFormat {
  Json = 'json',
  Markdown = 'markdown',
}

export interface InsightBridgeConfig {
  adxAuthMethod?: AdxAuthMethod;
  queryTimeout?: number;
  responseFormat?: ResponseFormat;
  markdownMaxCellLength?: number;
  maxResponseLength?: number;
  minRowsInResponse?: number;
  adxClusterUrl?: string;
  defaultDatabase?: string;
  defaultProvider?: string;
  enableQueryStatistics?: boolean;
  enablePrompts?: boolean;
}

export const DEFAULT_CONFIG: Partial<InsightBridgeConfig> = {
  adxAuthMethod: AdxAuthMethod.AzureIdentity,
  queryTimeout: 60000,
  responseFormat: ResponseFormat.Json,
  markdownMaxCellLength: 1000,
  maxResponseLength: 12000,
  minRowsInResponse: 1,
  enableQueryStatistics: false,
  enablePrompts: true,
};

export function validateConfig(config: Partial<InsightBridgeConfig>): InsightBridgeConfig {
  return {
    ...DEFAULT_CONFIG,
    ...config,
  } as InsightBridgeConfig;
}
