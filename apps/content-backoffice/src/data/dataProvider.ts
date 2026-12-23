import { strapiDataProvider, strapiHttpClient } from 'ra-strapi';
import type { DataProvider, GetListParams } from 'react-admin';

import { STRAPI_URL } from '../config';
import { withWakeBootstrapGuard } from '../deploy/wakeBootstrap';
import {
  deleteAsset,
  fetchAsset,
  fetchAssetList,
  fetchAssetsByIds,
  saveAsset,
} from './assetData';
import { attachReceiptToTransaction } from './receiptDraft';
import {
  assembleTransactionList,
  buildTransactionFilters,
  encodeStrapiQuery,
  transactionPopulate,
  type PublicationStatus,
  type StrapiTransaction,
} from './transactionList';
import { loadTransactionRecord } from './transactionRecord';
import { discardTransactionDraft } from './transactionDiscard';
import {
  deleteTransactionRow,
  purgeTransactionExpansion,
} from './transactionDelete';
import { publishTransactionDraft } from './transactionPublish';
import {
  convertTransaction as postConvertTransaction,
  type ConvertOverridesPayload,
} from './transactionWorkflow';
import {
  createTransactionDraft,
  updateTransactionDraft,
} from './transactionDraft';
import { withDocumentId } from './withDocumentId';

const httpClient = withWakeBootstrapGuard(strapiHttpClient());
const PAGE_SIZE = 100;

type StrapiListResponse = {
  data?: StrapiTransaction[];
  meta?: { pagination?: { pageCount?: number } };
};

async function fetchTransactions(
  status: PublicationStatus,
  strapiFilters: Record<string, unknown>,
): Promise<StrapiTransaction[]> {
  const rows: StrapiTransaction[] = [];
  let page = 1;
  let pageCount = 1;

  do {
    const query = encodeStrapiQuery({
      populate: transactionPopulate,
      status,
      pagination: { page, pageSize: PAGE_SIZE, withCount: true },
      ...(Object.keys(strapiFilters).length > 0
        ? { filters: strapiFilters }
        : {}),
    });
    const { json } = (await httpClient(
      `${STRAPI_URL}/api/transactions?${query}`,
    )) as { json: StrapiListResponse };
    rows.push(...(json.data ?? []));
    pageCount = json.meta?.pagination?.pageCount ?? 1;
    page += 1;
  } while (page <= pageCount && page <= 50);

  return rows;
}

const strapiProvider = strapiDataProvider({
  baseURL: STRAPI_URL,
  httpClient,
});

async function getTransactionList(params: GetListParams) {
  const { status, strapiFilters } = buildTransactionFilters(
    params.filter ?? {},
  );
  const [drafts, published] = await Promise.all([
    status === 'published'
      ? Promise.resolve([])
      : fetchTransactions('draft', strapiFilters),
    fetchTransactions('published', strapiFilters),
  ]);
  return assembleTransactionList(drafts, published, params);
}

const ASSETS = 'assets';

export const dataProvider = withDocumentId({
  ...strapiProvider,
  getList: (resource, params) => {
    if (resource === ASSETS)
      return fetchAssetList(httpClient, STRAPI_URL, params);
    return resource === 'transactions'
      ? getTransactionList(params)
      : strapiProvider.getList(resource, params);
  },
  getMany: async (resource, params) =>
    resource === ASSETS
      ? { data: await fetchAssetsByIds(httpClient, STRAPI_URL, params.ids) }
      : strapiProvider.getMany(resource, params),
  update: async (resource, params) =>
    resource === ASSETS
      ? {
          data: await saveAsset(
            httpClient,
            STRAPI_URL,
            params.data as Record<string, unknown>,
            String(params.id),
          ),
        }
      : strapiProvider.update(resource, params),
  delete: async (resource, params) => {
    if (resource !== ASSETS) return strapiProvider.delete(resource, params);
    await deleteAsset(httpClient, STRAPI_URL, String(params.id));
    return { data: params.previousData ?? { id: params.id } };
  },
  getOne: async (resource, params) => {
    if (resource === ASSETS) {
      return {
        data: await fetchAsset(httpClient, STRAPI_URL, String(params.id)),
      };
    }
    if (resource !== 'transactions') {
      return strapiProvider.getOne(resource, params);
    }
    const row = await loadTransactionRecord(
      httpClient,
      STRAPI_URL,
      String(params.id),
    );
    if (!row) {
      const missing = new Error('Not found') as Error & { status: number };
      missing.status = 404;
      throw missing;
    }
    return { data: row };
  },
  create: async (resource, params) =>
    resource === ASSETS
      ? {
          data: await saveAsset(
            httpClient,
            STRAPI_URL,
            params.data as Record<string, unknown>,
          ),
        }
      : resource === 'transactions'
        ? createTransactionDraft(
            httpClient,
            STRAPI_URL,
            params.data as Record<string, unknown>,
          )
        : strapiProvider.create(resource, params),
} as DataProvider);

export function publishTransaction(
  documentId: string,
  options?: { eggAuto?: boolean },
) {
  return publishTransactionDraft(httpClient, STRAPI_URL, documentId, options);
}

export function discardTransaction(documentId: string) {
  return discardTransactionDraft(httpClient, STRAPI_URL, documentId);
}

/** Controller-only guarded delete of one transaction (receipts cascade). */
export function deleteTransaction(documentId: string) {
  return deleteTransactionRow(httpClient, STRAPI_URL, documentId);
}

/** Controller-only: delete all expanded + storno rows of an `original`. */
export function purgeExpansion(originalDocumentId: string) {
  return purgeTransactionExpansion(httpClient, STRAPI_URL, originalDocumentId);
}

export function saveTransactionDraft(
  documentId: string,
  data: Record<string, unknown>,
) {
  return updateTransactionDraft(httpClient, STRAPI_URL, documentId, data);
}

export function createNewTransactionDraft(data: Record<string, unknown>) {
  return createTransactionDraft(httpClient, STRAPI_URL, data);
}

export function convertTransactionToWorkflow(
  transactionDocumentId: string,
  workflowDocumentId: string,
  overrides?: ConvertOverridesPayload,
) {
  return postConvertTransaction(httpClient, STRAPI_URL, {
    transactionDocumentId,
    workflowDocumentId,
    overrides,
  });
}

export function attachTransactionReceipt(
  documentId: string,
  input: {
    file: File;
    vendor: unknown;
    receiptTypeId: unknown;
    date: unknown;
    amount: unknown;
    description: unknown;
  },
) {
  return attachReceiptToTransaction(httpClient, STRAPI_URL, documentId, input);
}
