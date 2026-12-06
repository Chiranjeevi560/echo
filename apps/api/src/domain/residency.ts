/* Where the security log lives (ADR 0019 decision 8): CERT-In's FAQ Q36 asks a provider serving people in India to keep
   logs "in Indian jurisdiction", so production refuses to start unless SECURITY_LOG_REGION names a region in India.
   The database adapter is the store for now, so this is the database's region. */
export const INDIAN_REGIONS: Readonly<Record<string, string>> = {
  blr1: 'DigitalOcean Bangalore', 'ap-south-1': 'AWS Mumbai', 'ap-south-2': 'AWS Hyderabad', 'asia-south1': 'Google Cloud Mumbai',
  'asia-south2': 'Google Cloud Delhi', centralindia: 'Azure Pune', southindia: 'Azure Chennai', westindia: 'Azure Mumbai',
  jioindiawest: 'Azure Jamnagar', jioindiacentral: 'Azure Nagpur',
};
/** Throws unless production names an Indian region; elsewhere (tests, development) any value or none is fine. */
export function residencyDecision(env: Record<string, string | undefined>): void {
  if (env.NODE_ENV !== 'production') return;
  const r = env.SECURITY_LOG_REGION ?? '';
  if (!Object.hasOwn(INDIAN_REGIONS, r)) throw new Error(`SECURITY_LOG_REGION must be a region in India (${Object.keys(INDIAN_REGIONS).join(', ')}); the security log stays in India (ADR 0019)`);
}
