// In-memory LRU caching for performance optimization
import { LRUCache } from "lru-cache";
import type { DocumentType } from "./db/types";

// Types for cached data
export interface CachedDocument {
  documentId: string;
  classification?: {
    documentType: string;
    subtype: string | null;
    confidence: number;
    reasoning: string;
  };
  extraction?: unknown;
}

export interface CachedCustomTypes {
  types: Array<{
    id: string;
    name: string;
    code: string;
    description: string;
    parentType: DocumentType | null;
    keyIndicators: string[];
    examples: string[];
    priority: number;
  }>;
  prompt: string;
}

// Cache for file hashes (deduplication) - 30 minute TTL
export const fileHashCache = new LRUCache<string, CachedDocument>({
  max: 500,
  ttl: 1000 * 60 * 30, // 30 minutes
});

// Cache for custom document types - 5 minute TTL
export const customTypesCache = new LRUCache<string, CachedCustomTypes>({
  max: 10,
  ttl: 1000 * 60 * 5, // 5 minutes
});

// Cache for stats queries - 2 minute TTL
export const statsCache = new LRUCache<string, Record<string, unknown>>({
  max: 20,
  ttl: 1000 * 60 * 2, // 2 minutes
});

// Cache invalidation helpers
export type CacheName = "customTypes" | "stats" | "fileHash";

export function invalidateCache(cacheName: CacheName, key?: string): void {
  switch (cacheName) {
    case "customTypes":
      if (key) customTypesCache.delete(key);
      else customTypesCache.clear();
      break;
    case "stats":
      if (key) statsCache.delete(key);
      else statsCache.clear();
      break;
    case "fileHash":
      if (key) fileHashCache.delete(key);
      else fileHashCache.clear();
      break;
  }
}

// Get cache statistics for monitoring
export function getCacheStats(): {
  fileHash: { size: number; max: number };
  customTypes: { size: number; max: number };
  stats: { size: number; max: number };
} {
  return {
    fileHash: { size: fileHashCache.size, max: fileHashCache.max },
    customTypes: { size: customTypesCache.size, max: customTypesCache.max },
    stats: { size: statsCache.size, max: statsCache.max },
  };
}
