import { evaluateCompleteness, isCanonical } from '@ai-hq/domain';
import type { BrandKit } from '@ai-hq/domain';
import { eq } from 'drizzle-orm';
import type { SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
// TODO(Claude): import from @ai-hq/shared
import {
  dateTimeSchema,
  storedStateSchema,
  validateBrandKitInput,
} from '../../../../packages/shared/src/brandKit';
// TODO(Claude): import from @ai-hq/shared
import type { Issue } from '../../../../packages/shared/src/brandKit';
import { brandKitTable } from '../db/schema';

const BRAND_KIT_ID = 1;

function storedState(brandKit: BrandKit, updatedAt: string) {
  return {
    state: 'stored' as const,
    brandKit,
    completeness: evaluateCompleteness(brandKit),
    updatedAt,
  };
}

type StoredState = ReturnType<typeof storedState>;
export type BrandKitState =
  StoredState | { state: 'missing' } | { state: 'invalid'; issues: Issue[] };

export interface BrandKitRepository {
  read(): Promise<BrandKitState>;
  save(brandKit: BrandKit, updatedAt: string): Promise<StoredState>;
}

function readKit(data: string): ReturnType<typeof validateBrandKitInput> {
  let raw: unknown;
  try {
    raw = JSON.parse(data);
  } catch {
    return {
      ok: false,
      issues: [
        {
          path: [],
          code: 'invalid_json',
          message: 'El brand kit guardado no contiene JSON válido.',
        },
      ],
    };
  }
  const kit = validateBrandKitInput(raw);
  if (kit.ok && !isCanonical(kit.brandKit)) {
    return {
      ok: false,
      issues: [
        { path: [], code: 'not_canonical', message: 'El brand kit guardado no está normalizado.' },
      ],
    };
  }
  return kit;
}

export function createBrandKitRepository(db: SqliteRemoteDatabase): BrandKitRepository {
  return {
    async read() {
      const row = await db
        .select()
        .from(brandKitTable)
        .where(eq(brandKitTable.id, BRAND_KIT_ID))
        .get();
      if (!row) return { state: 'missing' };

      const kit = readKit(row.data);
      const validDate = dateTimeSchema.safeParse(row.updatedAt).success;
      if (kit.ok && validDate) return storedState(kit.brandKit, row.updatedAt);

      const issues = kit.ok ? [] : kit.issues;
      if (!validDate) {
        issues.push({
          path: ['updatedAt'],
          code: 'invalid_date',
          message: 'La fecha de guardado debe estar en formato ISO 8601.',
        });
      }
      return { state: 'invalid', issues };
    },

    async save(brandKit, updatedAt) {
      const state = storedStateSchema.parse(storedState(brandKit, updatedAt));
      const values = { data: JSON.stringify(state.brandKit), updatedAt };
      await db
        .insert(brandKitTable)
        .values({ id: BRAND_KIT_ID, ...values })
        .onConflictDoUpdate({
          target: brandKitTable.id,
          set: values,
        })
        .run();
      return state;
    },
  };
}
