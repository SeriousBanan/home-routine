import i18n from 'i18next';
import { ApiError } from '../api/client';

/** Human-readable message for an API failure; falls back to a network hint. */
export function errMessage(err: unknown): string {
  if (err instanceof ApiError) return err.detail;
  return i18n.t('common.networkError');
}

export function formatDateTime(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

export function formatDate(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(date);
}
