/** Every kind of document the app can read, and the request for each. Shared by the app and the server. */
import { receiptRequest } from '../receipts/receipt';
import { modelo130Request } from '../tax/modelo130Scan';
import type { ScanFile } from './common';

export type ScanKind = 'receipt' | 'modelo130';
export const SCAN_KINDS: ScanKind[] = ['receipt', 'modelo130'];

export const requestFor = (kind: ScanKind, file: ScanFile) => (kind === 'modelo130' ? modelo130Request(file) : receiptRequest(file));
