import { markdownTable } from 'markdown-table';

interface MarkdownTableLibraryOptions {
  padding?: boolean;
  alignDelimiters?: boolean;
  stringLength?: (str: string) => number;
}

export interface QueryResult {
  name?: string;
  data: Array<Record<string, unknown>>;
  metadata: {
    rowCount: number;
    isPartial: boolean;
    requestedLimit: number;
    hasMoreResults: boolean;
    reducedForResponseSize?: boolean;
    originalRowsAvailable?: number;
    globalCharLimit?: number;
    responseCharCount?: number;
    queryStatistics?: {
      totalCpu?: string;
      executionTime?: string;
      extentsTotal?: number;
      extentsScanned?: number;
      resourceUsage?: Record<string, unknown>;
    };
  };
  message?: string;
}

export interface MarkdownTableOptions {
  maxColumnWidth?: number;
  showMetadata?: boolean;
}

function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'string') {
    return value.replace(/\n/g, ' ').trim();
  } else if (typeof value === 'number') {
    return value.toString();
  } else if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  } else if (value instanceof Date) {
    return value.toISOString();
  } else {
    try {
      return JSON.stringify(value).replace(/\n/g, ' ').trim();
    } catch {
      return String(value).replace(/\n/g, ' ').trim();
    }
  }
}

function truncateString(str: string, maxLength: number): string {
  if (str.length <= maxLength) {
    return str;
  }
  return str.substring(0, maxLength - 3) + '...';
}

function createStringLengthWithLimit(maxLength: number) {
  return (str: string): number => {
    if (str.length <= maxLength) {
      return str.length;
    }
    return maxLength;
  };
}

function generateMetadataSummary(
  metadata: QueryResult['metadata'],
  message?: string,
): string {
  const summary = [
    `**Query Results Summary:**`,
    `- Rows returned: ${metadata.rowCount}`,
    `- Total limit: ${metadata.requestedLimit}`,
    `- Partial results: ${metadata.isPartial ? 'Yes' : 'No'}`,
    `- Has more results: ${metadata.hasMoreResults ? 'Yes' : 'No'}`,
  ];

  if (metadata.reducedForResponseSize) {
    summary.push(`- Reduced for response size: Yes`);
    if (metadata.originalRowsAvailable) {
      summary.push(
        `- Original rows available: ${metadata.originalRowsAvailable}`,
      );
    }
  }

  if (metadata.responseCharCount && metadata.globalCharLimit) {
    summary.push(
      `- Response size: ${metadata.responseCharCount} / ${metadata.globalCharLimit} chars`,
    );
  }

  if (metadata.queryStatistics) {
    summary.push(`**Query Performance:**`);
    if (metadata.queryStatistics.totalCpu) {
      summary.push(`- Total CPU: ${metadata.queryStatistics.totalCpu}`);
    }
    if (metadata.queryStatistics.executionTime) {
      summary.push(
        `- Execution time: ${metadata.queryStatistics.executionTime}`,
      );
    }
    if (metadata.queryStatistics.extentsTotal !== undefined) {
      summary.push(`- Extents total: ${metadata.queryStatistics.extentsTotal}`);
    }
    if (metadata.queryStatistics.extentsScanned !== undefined) {
      summary.push(
        `- Extents scanned: ${metadata.queryStatistics.extentsScanned}`,
      );
    }
  }

  if (message) {
    summary.push(`- Note: ${message}`);
  }

  return summary.join('\n');
}

export function formatAsMarkdownTable(
  result: QueryResult,
  options: MarkdownTableOptions = {},
): string {
  const { data, metadata, message } = result;
  const { maxColumnWidth, showMetadata = true } = options;

  if (!data || data.length === 0) {
    const metadataSection = showMetadata
      ? `\n\n${generateMetadataSummary(metadata, message)}`
      : '';
    return `*No results returned*${metadataSection}`;
  }

  const columns = Object.keys(data[0]);

  if (columns.length === 0) {
    const metadataSection = showMetadata
      ? `\n\n${generateMetadataSummary(metadata, message)}`
      : '';
    return `*No columns found in results*${metadataSection}`;
  }

  const tableData = [
    columns,
    ...data.map(row =>
      columns.map(col => {
        const value = formatCellValue(row[col]);
        return maxColumnWidth ? truncateString(value, maxColumnWidth) : value;
      }),
    ),
  ];

  const markdownOptions: MarkdownTableLibraryOptions = {
    padding: true,
    alignDelimiters: true,
  };

  if (maxColumnWidth) {
    markdownOptions.stringLength = createStringLengthWithLimit(maxColumnWidth);
  }

  const table = markdownTable(tableData, markdownOptions);

  const metadataSection = showMetadata
    ? `\n\n${generateMetadataSummary(metadata, message)}`
    : '';

  return `${table}${metadataSection}`;
}

export function formatQueryResult(
  result: QueryResult,
  format: 'json' | 'markdown',
  options?: MarkdownTableOptions,
): string {
  if (format === 'markdown') {
    return formatAsMarkdownTable(result, options);
  }

  return JSON.stringify(result, null, 2);
}
