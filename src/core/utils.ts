export function criticalLog(message: string): void {
  process.stderr.write(`${message}\n`);
}

export function debugLog(message: string): void {
  if (process.env.DEBUG_SERVER === '1') {
    process.stderr.write(`${message}\n`);
  }
}
