import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const SRC = path.join(ROOT, 'src');
export const DIST = path.join(ROOT, 'dist');
export const PRODUCT_FILE = path.join(SRC, 'data', 'product.json');
export const CONTENT_FILE = path.join(SRC, 'data', 'content.json');
