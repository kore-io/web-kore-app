import { useTranslation } from 'react-i18next';
import type { MeResponse } from '../../shared/api/generated/model';
import { formatCents } from '../../shared/money';

/**
 * O saldo do vendedor na Minha conta (Conta RN08; decisão 484(7)): o que ele tem e o caminho do
 * privacidade@ para receber depois de excluir. Sem Dados para receber; só o vendedor o recebe.
 */
export function ReferrerBalanceSection({ referrer }: { referrer: MeResponse['referrer'] }) {
  const { t } = useTranslation('account');
  if (referrer?.kind !== 'seller' || referrer.balanceCents === null) return null;
  const { balanceCents } = referrer;
  return (
    <section className="kore-account__section" aria-labelledby="kore-account-balance">
      <h2 id="kore-account-balance" className="kore-account__title">
        {t('referrerBalance.title')}
      </h2>
      <p className="kore-account__text">
        {balanceCents > 0
          ? t('referrerBalance.text', { value: formatCents({ cents: balanceCents }) })
          : t('referrerBalance.zero')}
      </p>
    </section>
  );
}
