/** Logs the underlying cause: the outer error from Drizzle contains Clients' messages and phone numbers. */
export function logError(what: string, error: unknown) {
  console.error(what, error instanceof Error && error.cause ? error.cause : error)
}
