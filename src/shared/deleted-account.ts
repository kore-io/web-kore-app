import { i18n } from './i18n/i18n';

/** "Conta excluída" (Conta RN11): sai da marca `accountDeleted`, nunca do nome vazio. */
export const deletedAccountText = () => i18n.t('common:deletedAccount');

export const shownName = <T extends string | null | undefined>({
  name,
  accountDeleted,
}: {
  name: T;
  accountDeleted?: boolean | undefined;
}): T | string => (accountDeleted ? deletedAccountText() : name);
