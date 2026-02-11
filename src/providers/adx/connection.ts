import { TokenCredential } from '@azure/identity';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { Client, KustoConnectionStringBuilder } from 'azure-kusto-data';
import { createAdxCredential } from './auth.js';
import { ConnectionError, QueryError } from '../../core/errors.js';
import { criticalLog, debugLog } from '../../core/utils.js';
import { InsightBridgeConfig } from '../../config/config.js';
import { AdxQueryResult } from './types.js';

const tracer = trace.getTracer('adx-connection');

export class AdxConnection {
  private client: Client | null = null;
  private database: string | null = null;
  private config: InsightBridgeConfig;
  private tokenCredential: TokenCredential;

  constructor(config: InsightBridgeConfig) {
    this.config = config;
    this.tokenCredential = createAdxCredential(config.adxAuthMethod);
  }

  async initialize(
    clusterUrl: string,
    database: string,
  ): Promise<{ success: boolean; cluster: string; database: string }> {
    return tracer.startActiveSpan('initialize', async span => {
      try {
        span.setAttribute('clusterUrl', clusterUrl);
        span.setAttribute('database', database);

        debugLog(
          `Initializing connection to ${clusterUrl}, database: ${database}`,
        );

        let connectionString;

        if (this.config.adxAuthMethod === 'azure-cli') {
          debugLog('Using Azure CLI authentication for connection');
          connectionString =
            KustoConnectionStringBuilder.withAzLoginIdentity(clusterUrl);
        } else {
          debugLog(
            'Using Azure Identity (DefaultAzureCredential) for connection',
          );
          connectionString = KustoConnectionStringBuilder.withTokenCredential(
            clusterUrl,
            this.tokenCredential,
          );
        }

        const tempClient = new Client(connectionString);
        await tempClient.execute(database, 'print now()');

        this.client = tempClient;
        this.database = database;

        debugLog('Connection initialized successfully');
        span.setStatus({ code: SpanStatusCode.OK });

        return {
          success: true,
          cluster: clusterUrl,
          database: database,
        };
      } catch (error) {
        let errorMessage =
          error instanceof Error ? error.message : String(error);

        if (error && typeof error === 'object' && 'response' in error) {
          const response = (error as any).response;
          if (response?.data?.error?.['@message']) {
            errorMessage = response.data.error['@message'];
          } else if (response?.data?.error?.message) {
            errorMessage = response.data.error.message;
          }
        }

        criticalLog(`Failed to initialize connection: ${errorMessage}`);

        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: errorMessage,
        });

        throw new ConnectionError(errorMessage);
      } finally {
        span.end();
      }
    });
  }

  async executeQuery(database: string, query: string): Promise<any> {
    return tracer.startActiveSpan('executeQuery', async span => {
      try {
        span.setAttribute('database', database);
        span.setAttribute('query', query);

        if (!this.client) {
          throw new ConnectionError('Connection not initialized');
        }

        debugLog(`Executing query on database ${database}: ${query}`);

        const timeout = this.config.queryTimeout || 60000;

        let timeoutHandle: NodeJS.Timeout;
        const queryPromise = this.client.execute(database, query);

        const rawResult = await new Promise((resolve, reject) => {
          timeoutHandle = setTimeout(() => {
            reject(new QueryError(`Query timed out after ${timeout}ms`));
          }, timeout);

          queryPromise
            .then(result => {
              clearTimeout(timeoutHandle);
              resolve(result);
            })
            .catch(err => {
              clearTimeout(timeoutHandle);
              reject(err);
            });
        });

        debugLog(`Raw Kusto Response: ${JSON.stringify(rawResult, null, 2)}`);

        const formattedResult = rawResult as AdxQueryResult;

        debugLog('Query executed successfully');
        span.setStatus({ code: SpanStatusCode.OK });

        return formattedResult;
      } catch (error) {
        let errorMessage =
          error instanceof Error ? error.message : String(error);

        if (error && typeof error === 'object' && 'response' in error) {
          const response = (error as any).response;
          if (response?.data?.error?.['@message']) {
            errorMessage = response.data.error['@message'];
          } else if (response?.data?.error?.message) {
            errorMessage = response.data.error.message;
          }
        }

        criticalLog(`Failed to execute query: ${errorMessage}`);

        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: errorMessage,
        });

        const customError = new Error(errorMessage);
        throw customError;
      } finally {
        span.end();
      }
    });
  }

  getDatabase(): string {
    if (!this.database) {
      throw new ConnectionError('Connection not initialized');
    }

    return this.database;
  }

  isInitialized(): boolean {
    return this.client !== null && this.database !== null;
  }
}
