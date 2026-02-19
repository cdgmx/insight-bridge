# Configuration Guide

This guide covers all configuration options for InsightBridge.

## Quick Reference

| Option | Environment Variable | Default | Description |
|--------|-------------------|---------|-------------|
| Auth Method | `INSIGHTBRIDGE_ADX_AUTH_METHOD` | `azure-identity` | Authentication method |
| Query Timeout | `INSIGHTBRIDGE_QUERY_TIMEOUT_MS` | `60000` | Query timeout in milliseconds |
| Response Format | `INSIGHTBRIDGE_RESPONSE_FORMAT` | `json` | Response format (json, markdown) |
| Max Rows | `INSIGHTBRIDGE_MAX_ROWS` | `12000` | Maximum response characters |
| Min Rows | `INSIGHTBRIDGE_MIN_RESPONSE_ROWS` | `1` | Minimum rows to return |
| Markdown Cell Length | `INSIGHTBRIDGE_MARKDOWN_MAX_CELL_LENGTH` | `1000` | Max chars per table cell |
| Cluster URL | `INSIGHTBRIDGE_ADX_CLUSTER_URL` | - | ADX cluster for auto-connect |
| Database | `INSIGHTBRIDGE_DEFAULT_DATABASE` | - | Default database |
| Enable Prompts | `INSIGHTBRIDGE_ENABLE_PROMPTS` | `true` | Enable MCP prompts |
| Enable Query Stats | `INSIGHTBRIDGE_ENABLE_QUERY_STATISTICS` | `false` | Enable query statistics |

## Authentication Configuration

### Authentication Methods

The server supports two authentication methods:

1. **Azure Identity (Default)**: Uses `DefaultAzureCredential` for automatic token acquisition
2. **Azure CLI**: Uses locally authenticated Azure CLI session

### Setting Authentication

```bash
# Use Azure Identity (recommended)
INSIGHTBRIDGE_ADX_AUTH_METHOD=azure-identity

# Use Azure CLI
INSIGHTBRIDGE_ADX_AUTH_METHOD=azure-cli
```

### When Using Azure CLI

1. Install Azure CLI
2. Login: `az login`
3. Verify login: `az account show`

## Query Configuration

### Timeout Settings

```bash
# Set query timeout to 2 minutes (default: 60000ms = 1 minute)
INSIGHTBRIDGE_QUERY_TIMEOUT_MS=120000
```

### Response Format

```bash
# JSON format (default)
INSIGHTBRIDGE_RESPONSE_FORMAT=json

# Markdown format
INSIGHTBRIDGE_RESPONSE_FORMAT=markdown
```

### Result Size Control

```bash
# Maximum total response character count
INSIGHTBRIDGE_MAX_ROWS=12000

# Minimum rows to return when data exists
INSIGHTBRIDGE_MIN_RESPONSE_ROWS=1

# Maximum characters per cell in markdown tables
INSIGHTBRIDGE_MARKDOWN_MAX_CELL_LENGTH=1000
```

## Auto-Connection Configuration

The server can automatically connect to a cluster on startup:

```bash
INSIGHTBRIDGE_ADX_CLUSTER_URL=https://your-cluster.kusto.windows.net
INSIGHTBRIDGE_DEFAULT_DATABASE=your-database-name
```

## OpenTelemetry Configuration

Enable distributed tracing:

```bash
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317/v1/traces
```

## Feature Flags

### Query Statistics

Enables extraction of query performance statistics (CPU time, execution time, extents scanned):

```bash
INSIGHTBRIDGE_ENABLE_QUERY_STATISTICS=true
```

### MCP Prompts

Enables MCP prompts for guided data exploration:

```bash
INSIGHTBRIDGE_ENABLE_PROMPTS=true
```

## Platform-Specific Configuration

### Cline

Add this to your `cline_mcp_settings.json`:

```json
{
  "mcpServers": {
    "insightbridge": {
      "command": "npx",
      "args": ["-y", "insightbridge"],
      "env": {},
      "disabled": false,
      "autoApprove": [
        "connect",
        "list-tables",
        "describe-table",
        "run-query"
      ]
    }
  }
}
```

### Visual Studio Code

Add this to your `settings.json`:

```json
{
  "mcp": {
    "servers": {
      "insightbridge": {
        "type": "stdio",
        "command": "npx",
        "args": ["-y", "insightbridge"]
      }
    }
  }
}
```

### Claude Desktop

Add this to your Claude Desktop configuration file:

```json
{
  "mcpServers": {
    "insightbridge": {
      "command": "npx",
      "args": ["-y", "insightbridge"]
    }
  }
}
```

## Performance Tuning

### Schema Caching

The server automatically caches table schemas to reduce redundant calls. No configuration is needed - this happens automatically.

### Connection Management

The server maintains connection state for efficiency. Connections are automatically managed and don't require manual configuration.

## Security Considerations

### Environment Variables

- Store sensitive configuration in `.env` files
- Never commit `.env` files to version control
- Use environment-specific configuration for different deployments

### Authentication Tokens

- Azure CLI tokens are automatically managed
- Tokens are cached securely by the Azure SDK
- No manual token management is required

## Troubleshooting Configuration

### Common Issues

1. **Authentication Failures**
   - Verify `az login` status
   - Check Azure permissions for the target cluster
   - Ensure correct `INSIGHTBRIDGE_ADX_AUTH_METHOD` setting

2. **Query Timeouts**
   - Increase `INSIGHTBRIDGE_QUERY_TIMEOUT_MS` for long queries
   - Optimize queries for better performance
   - Consider using query result limiting

3. **Response Size Issues**
   - Adjust `INSIGHTBRIDGE_MAX_ROWS` for your use case
   - Use `INSIGHTBRIDGE_MIN_RESPONSE_ROWS` to ensure minimum data
   - Consider switching between JSON and Markdown formats

4. **OpenTelemetry Problems**
   - Verify OTLP endpoint is accessible
   - Check network connectivity to the collector
   - Ensure correct endpoint format (include /v1/traces)

### Debug Mode

For troubleshooting, you can enable debug output:

```bash
DEBUG_SERVER=1 npx insightbridge
```

This will provide additional logging to help diagnose issues.
