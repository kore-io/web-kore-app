import { Checkbox, DateField, Divider, Input, Label, Radio } from '@kore-io/design';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { shortDate } from '../../shared/date-texts';
import { formatCents, formatRulePrice } from '../../shared/money';
import {
  calculatePublicationQuote,
  compareOptions,
  evaluateCalculatorDates,
  localTodayIso,
  parseMoneyToCents,
  parsePercentToBasisPoints,
  referralActivationCents,
  type FeePayer,
} from './calculator';
import {
  DEFAULT_PUBLIC_PRICING,
  formatPercent,
  pricingTextValues,
  type PublicPricing,
} from './public-pricing';

export interface PriceComparatorProps {
  pricing?: PublicPricing | undefined;
  /** Data de referência `AAAA-MM-DD` (injetada nos testes; no navegador usa a data local). */
  today?: string | undefined;
  /** Oculta o cabeçalho interno quando a página `/comparar` já exibe o `<h1>` acima. */
  hideHeading?: boolean | undefined;
}

/**
 * Calculadora de valor + Comparador honesto "Quanto custa cada opção?" (Navegação; Preço e
 * cotação RN01 a RN03, RN07 e RN08; decisões 343(3), 376(5) e 378).
 * Tudo roda no navegador em centavos inteiros: nada é guardado nem enviado.
 */
export function PriceComparator({
  pricing = DEFAULT_PUBLIC_PRICING,
  today,
  hideHeading = false,
}: PriceComparatorProps) {
  const { t } = useTranslation('institutional');
  const resolvedToday = today ?? localTodayIso();
  const CardHeading = hideHeading ? 'h2' : 'h3';

  const [eventDate, setEventDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [hasReferral, setHasReferral] = useState(false);

  const [giftsRaw, setGiftsRaw] = useState('');
  const [feeRateRaw, setFeeRateRaw] = useState('');
  const [feePayer, setFeePayer] = useState<FeePayer>('couple');
  const [paidPlanRaw, setPaidPlanRaw] = useState('');

  const eventDateId = useId();
  const eventDateErrorId = useId();
  const endDateId = useId();
  const endDateHintId = useId();
  const endDateErrorId = useId();
  const giftsId = useId();
  const giftsHintId = useId();
  const giftsErrorId = useId();
  const feeRateId = useId();
  const feeRateHintId = useId();
  const feeRateErrorId = useId();
  const feePayerName = useId();
  const paidPlanId = useId();
  const paidPlanHintId = useId();
  const paidPlanErrorId = useId();

  const baseValues = pricingTextValues({ pricing });
  const refActivationFormatted = formatRulePrice({
    cents: referralActivationCents({ pricing }),
  });

  const dateEval = evaluateCalculatorDates({
    today: resolvedToday,
    eventDate,
    endDate,
    pricing,
  });

  const koreQuote =
    dateEval.status === 'default' || dateEval.status === 'valid'
      ? calculatePublicationQuote({ months: dateEval.months, hasReferral, pricing })
      : null;

  const giftsCents = parseMoneyToCents({ raw: giftsRaw });
  const feeRateBasisPoints = parsePercentToBasisPoints({ raw: feeRateRaw });
  const parsedPaidPlanCents = parseMoneyToCents({ raw: paidPlanRaw });

  // Erros dos campos do comparador (decisão 390; Pena I3, nota 2): entrada inválida mostra erro
  // no campo em vez de tratar como campo vazio.
  const giftsError =
    giftsRaw.trim().length > 0 && giftsCents === null ? t('comparator.other.giftsError') : null;
  const feeRateError =
    feeRateRaw.trim().length > 0 && feeRateBasisPoints === null
      ? t('comparator.other.feeRateError')
      : null;
  const paidPlanError =
    paidPlanRaw.trim().length > 0 && parsedPaidPlanCents === null
      ? t('comparator.other.paidPlanError')
      : null;
  const hasOtherFieldError = Boolean(giftsError || feeRateError || paidPlanError);

  const paidPlanCents = parsedPaidPlanCents ?? 0;

  const rawComparison = compareOptions({
    koreCents: koreQuote?.cardTotalCents ?? null,
    giftsCents: hasOtherFieldError ? null : giftsCents,
    feeRateBasisPoints: hasOtherFieldError ? null : feeRateBasisPoints,
    feePayer,
    paidPlanCents,
  });
  const comparison = hasOtherFieldError ? { ...rawComparison, verdict: null } : rawComparison;

  const eventDateError =
    dateEval.status === 'event_too_old'
      ? t('comparator.kore.eventTooOldError', { maxMonths: baseValues.maxMonths })
      : null;

  const endDateError =
    dateEval.status === 'end_out_of_range'
      ? t('comparator.kore.endOutOfRangeError', {
          min: shortDate(dateEval.endDateMin),
          max: shortDate(dateEval.endDateMax),
        })
      : null;

  const endDateRangeHint =
    (dateEval.status === 'default' || dateEval.status === 'valid') &&
    dateEval.endDateMin &&
    dateEval.endDateMax
      ? t('comparator.kore.endDateHint', {
          min: shortDate(dateEval.endDateMin),
          max: shortDate(dateEval.endDateMax),
        })
      : null;

  const koreFormulaText = (() => {
    if (!koreQuote) return null;
    const monthsLabel =
      koreQuote.months === 1
        ? t('comparator.kore.monthSingular')
        : t('comparator.kore.monthPlural', { count: koreQuote.months });
    const params = {
      activation: formatRulePrice({ cents: koreQuote.activationCents }),
      monthsLabel,
      monthly: formatRulePrice({ cents: pricing.monthlyCents }),
      table: formatRulePrice({ cents: koreQuote.tableCents }),
      total: formatRulePrice({ cents: koreQuote.cardTotalCents }),
      pix: formatCents({ cents: koreQuote.pixTotalCents }),
    };
    if (koreQuote.capped && hasReferral) {
      return t('comparator.kore.formulaReferralCapped', params);
    }
    if (koreQuote.capped) {
      return t('comparator.kore.formulaCapped', params);
    }
    if (hasReferral) {
      return t('comparator.kore.formulaReferralUncapped', params);
    }
    return t('comparator.kore.formulaUncapped', params);
  })();

  const otherBreakdownText = (() => {
    if (
      hasOtherFieldError ||
      comparison.feeCents === null ||
      comparison.otherCoupleCents === null ||
      giftsCents === null ||
      feeRateBasisPoints === null
    ) {
      return null;
    }
    const rate = formatPercent({ percent: feeRateBasisPoints / 100 });
    const gifts = formatRulePrice({ cents: giftsCents });
    const fee = formatRulePrice({ cents: comparison.feeCents });
    if (feePayer === 'guests') {
      if (paidPlanCents > 0) {
        return t('comparator.other.breakdownGuestsWithPlan', {
          plan: formatRulePrice({ cents: paidPlanCents }),
          rate,
          gifts,
          fee,
        });
      }
      return t('comparator.other.breakdownGuests', { rate, gifts, fee });
    }
    if (paidPlanCents > 0) {
      return t('comparator.other.breakdownCoupleWithPlan', {
        rate,
        gifts,
        fee,
        plan: formatRulePrice({ cents: paidPlanCents }),
        total: formatRulePrice({ cents: comparison.otherCoupleCents }),
      });
    }
    return t('comparator.other.breakdownCouple', { rate, gifts, fee });
  })();

  const breakEvenText = (() => {
    switch (comparison.breakEven.kind) {
      case 'amount':
        return t('comparator.verdict.breakEvenAmount', {
          amount: formatRulePrice({ cents: comparison.breakEven.cents }),
        });
      case 'kore_always_cheaper':
        return t('comparator.verdict.breakEvenKoreAlways');
      case 'other_always_cheaper_zero_no_plan':
        return t('comparator.verdict.breakEvenOtherZeroNoPlan');
      case 'other_always_cheaper_zero_with_plan':
        return t('comparator.verdict.breakEvenOtherZeroWithPlan');
      case 'none':
        return null;
    }
  })();

  return (
    <div className="kore-inst-calc">
      {!hideHeading && (
        <div className="kore-inst-section__header">
          <h2 className="kore-inst-section__title">{t('comparator.title')}</h2>
          <p className="kore-inst-section__description">{t('comparator.subtitle')}</p>
        </div>
      )}

      {/* Sem JavaScript os campos aparecem, mas a conta não roda (decisão 504(4)). */}
      <noscript>
        <p className="kore-inst-calc__noscript">{t('comparator.noScript')}</p>
      </noscript>

      <div className="kore-inst-calc__grid">
        <section className="kore-inst-calc__card kore-inst-calc__card--kore">
          <div className="kore-inst-calc__card-head">
            <CardHeading className="kore-inst-calc__card-title">
              {t('comparator.kore.title')}
            </CardHeading>
            {dateEval.status === 'default' && (
              <p className="kore-inst-calc__badge">{t('comparator.kore.defaultBadge')}</p>
            )}
            <p className="kore-inst-calc__price kore-inst-calc__price--kore">
              {koreQuote
                ? formatRulePrice({ cents: koreQuote.cardTotalCents })
                : t('comparator.emptyValue')}
            </p>
            {koreFormulaText && <p className="kore-inst-calc__formula">{koreFormulaText}</p>}
            <p className="kore-inst-calc__legend">{t('comparator.kore.referenceLegend')}</p>
          </div>

          <Divider />

          <div className="kore-inst-calc__fields">
            <div className="kore-inst-calc__field">
              <Label htmlFor={eventDateId} optionalText={t('comparator.kore.optionalTag')}>
                {t('comparator.kore.eventDateLabel')}
              </Label>
              <DateField
                id={eventDateId}
                value={eventDate}
                onChange={(event) => setEventDate(event.target.value)}
                invalid={Boolean(eventDateError)}
                aria-describedby={eventDateError ? eventDateErrorId : undefined}
              />
              {eventDateError && (
                <p id={eventDateErrorId} role="alert" className="kore-inst-calc__error">
                  {eventDateError}
                </p>
              )}
            </div>

            <div className="kore-inst-calc__field">
              <Label htmlFor={endDateId}>{t('comparator.kore.endDateLabel')}</Label>
              <DateField
                id={endDateId}
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                invalid={Boolean(endDateError)}
                aria-describedby={
                  endDateError ? endDateErrorId : endDateRangeHint ? endDateHintId : undefined
                }
              />
              {endDateError ? (
                <p id={endDateErrorId} role="alert" className="kore-inst-calc__error">
                  {endDateError}
                </p>
              ) : (
                endDateRangeHint && (
                  <p id={endDateHintId} className="kore-inst-calc__hint">
                    {endDateRangeHint}
                  </p>
                )
              )}
            </div>

            <div className="kore-inst-calc__checkbox-group">
              <Checkbox
                className="kore-inst-calc__checkbox"
                checked={hasReferral}
                onChange={(event) => setHasReferral(event.target.checked)}
              >
                {t('comparator.kore.referralLabel')}
              </Checkbox>
              <p className="kore-inst-calc__hint">
                {t('comparator.kore.referralHint', { referralActivation: refActivationFormatted })}
              </p>
            </div>
          </div>
        </section>

        <section className="kore-inst-calc__card">
          <div className="kore-inst-calc__card-head">
            <CardHeading className="kore-inst-calc__card-title">
              {t('comparator.other.title')}
            </CardHeading>
            <p className="kore-inst-calc__price">
              {comparison.otherCoupleCents !== null
                ? formatRulePrice({ cents: comparison.otherCoupleCents })
                : t('comparator.emptyValue')}
            </p>
            {otherBreakdownText && <p className="kore-inst-calc__formula">{otherBreakdownText}</p>}
          </div>

          <Divider />

          <div className="kore-inst-calc__fields">
            <div className="kore-inst-calc__field">
              <Label htmlFor={giftsId}>{t('comparator.other.giftsLabel')}</Label>
              <Input
                id={giftsId}
                type="text"
                inputMode="decimal"
                value={giftsRaw}
                onChange={(event) => setGiftsRaw(event.target.value)}
                invalid={Boolean(giftsError)}
                aria-describedby={giftsError ? giftsErrorId : giftsHintId}
              />
              {giftsError ? (
                <p id={giftsErrorId} role="alert" className="kore-inst-calc__error">
                  {giftsError}
                </p>
              ) : (
                <p id={giftsHintId} className="kore-inst-calc__hint">
                  {t('comparator.other.giftsHint')}
                </p>
              )}
            </div>

            <div className="kore-inst-calc__field">
              <Label htmlFor={feeRateId}>{t('comparator.other.feeRateLabel')}</Label>
              <Input
                id={feeRateId}
                type="text"
                inputMode="decimal"
                value={feeRateRaw}
                onChange={(event) => setFeeRateRaw(event.target.value)}
                invalid={Boolean(feeRateError)}
                aria-describedby={feeRateError ? feeRateErrorId : feeRateHintId}
              />
              {feeRateError ? (
                <p id={feeRateErrorId} role="alert" className="kore-inst-calc__error">
                  {feeRateError}
                </p>
              ) : (
                <p id={feeRateHintId} className="kore-inst-calc__hint">
                  {t('comparator.other.feeRateHint')}
                </p>
              )}
            </div>

            <fieldset className="kore-inst-calc__fieldset">
              <legend className="kore-inst-calc__legend-label">
                {t('comparator.other.feePayerLegend')}
              </legend>
              <div className="kore-inst-calc__radios">
                <Radio
                  className="kore-inst-calc__radio"
                  name={feePayerName}
                  value="couple"
                  checked={feePayer === 'couple'}
                  onChange={() => setFeePayer('couple')}
                >
                  {t('comparator.other.feePayerCouple')}
                </Radio>
                <Radio
                  className="kore-inst-calc__radio"
                  name={feePayerName}
                  value="guests"
                  checked={feePayer === 'guests'}
                  onChange={() => setFeePayer('guests')}
                >
                  {t('comparator.other.feePayerGuests')}
                </Radio>
              </div>
            </fieldset>

            <div className="kore-inst-calc__field">
              <Label htmlFor={paidPlanId} optionalText={t('comparator.kore.optionalTag')}>
                {t('comparator.other.paidPlanLabel')}
              </Label>
              <Input
                id={paidPlanId}
                type="text"
                inputMode="decimal"
                value={paidPlanRaw}
                onChange={(event) => setPaidPlanRaw(event.target.value)}
                invalid={Boolean(paidPlanError)}
                aria-describedby={paidPlanError ? paidPlanErrorId : paidPlanHintId}
              />
              {paidPlanError ? (
                <p id={paidPlanErrorId} role="alert" className="kore-inst-calc__error">
                  {paidPlanError}
                </p>
              ) : (
                <p id={paidPlanHintId} className="kore-inst-calc__hint">
                  {t('comparator.other.paidPlanHint')}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      {comparison.verdict && (
        <div
          aria-live="polite"
          className={
            comparison.verdict.kind === 'kore_cheaper'
              ? 'kore-inst-calc__verdict kore-inst-calc__verdict--kore'
              : 'kore-inst-calc__verdict'
          }
        >
          {comparison.verdict.kind === 'incomplete' && (
            <p className="kore-inst-calc__verdict-hint">{t('comparator.verdict.incomplete')}</p>
          )}

          {comparison.verdict.kind === 'kore_cheaper' && (
            <p className="kore-inst-calc__verdict-main kore-inst-calc__verdict-main--kore">
              {t('comparator.verdict.koreCheaper', {
                diff: formatRulePrice({ cents: comparison.verdict.savingsCents }),
              })}
            </p>
          )}

          {comparison.verdict.kind === 'tie' && (
            <p className="kore-inst-calc__verdict-main">{t('comparator.verdict.tie')}</p>
          )}

          {comparison.verdict.kind === 'other_cheaper' && (
            <>
              <p className="kore-inst-calc__verdict-main">
                {comparison.verdict.guestsFeeCents > 0
                  ? t('comparator.verdict.otherCheaperGuests', {
                      diff: formatRulePrice({ cents: comparison.verdict.savingsCents }),
                      guestsFee: formatRulePrice({ cents: comparison.verdict.guestsFeeCents }),
                    })
                  : t('comparator.verdict.otherCheaper', {
                      diff: formatRulePrice({ cents: comparison.verdict.savingsCents }),
                    })}
              </p>
              <p className="kore-inst-calc__verdict-detail">
                {t('comparator.verdict.preferKoreAnyway')}
              </p>
            </>
          )}

          {comparison.verdict.kind !== 'incomplete' && (
            <div className="kore-inst-calc__verdict-notes">
              {breakEvenText && <p className="kore-inst-calc__verdict-note">{breakEvenText}</p>}
              <p className="kore-inst-calc__verdict-note">
                {t('comparator.verdict.pixNote', { pixDiscount: baseValues.pixDiscount })}
              </p>
            </div>
          )}
        </div>
      )}

      <section className="kore-inst-calc__explain">
        <CardHeading className="kore-inst-calc__explain-title">
          {t('comparator.howWeCalculate.title')}
        </CardHeading>
        <ul className="kore-inst-calc__explain-list">
          <li className="kore-inst-calc__explain-item">
            {t('comparator.howWeCalculate.koreLine', {
              activation: baseValues.activation,
              monthly: baseValues.monthly,
              cap: baseValues.cap,
              referralActivation: refActivationFormatted,
              pixDiscount: baseValues.pixDiscount,
            })}
          </li>
          <li className="kore-inst-calc__explain-item">
            {t('comparator.howWeCalculate.otherLine')}
          </li>
          <li className="kore-inst-calc__explain-item">
            {t('comparator.howWeCalculate.privacyLine')}
          </li>
        </ul>
      </section>
    </div>
  );
}
