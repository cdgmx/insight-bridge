import {
  AzureCliCredential,
  DefaultAzureCredential,
  TokenCredential,
} from '@azure/identity';
import { AuthenticationError } from '../../core/errors.js';
import { criticalLog, debugLog } from '../../core/utils.js';

export function createAdxCredential(
  method: string = 'azure-cli',
): TokenCredential {
  try {
    switch (method.toLowerCase()) {
      case 'azure-cli':
        debugLog('Using Azure CLI authentication');
        return new AzureCliCredential();

      case 'azure-identity':
        debugLog('Using Azure Identity authentication');
        return new DefaultAzureCredential();

      default:
        throw new AuthenticationError(
          `Unsupported authentication method: ${method}`,
        );
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    criticalLog(`Failed to create token credential: ${errorMessage}`);
    throw new AuthenticationError(
      `Failed to create token credential: ${errorMessage}`,
    );
  }
}
