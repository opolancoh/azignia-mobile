/** GET /api/version: the API's running release (D72) and the newest app per platform, where it's set (D136; missing on older APIs). */
export interface ApiVersion {
  version: string;
  latestApps?: Partial<Record<string, string>>;
}
