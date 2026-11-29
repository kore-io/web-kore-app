import { Alert, Input, Select } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';
import {
  CITY_MAX_LENGTH,
  COUPLE_PIX_KEY_TYPES,
  HOLDER_MAX_LENGTH,
  type CouplePixKeyFieldErrors,
  type CouplePixKeyFormValues,
  type CouplePixKeyType,
} from './pix-key-validation';

/**
 * Os 4 campos obrigatórios da chave Pix do casal (G1 RN02; decisões 115, 380 e 383):
 * Tipo de chave (padrão Aleatória + ajuda + Alert de CPF), Chave, Nome do titular (80)
 * e Cidade (60). Reutilizado no cadastro da 1ª chave e no Dialog Trocar chave Pix.
 */
export function CouplePixKeyFields({
  values,
  errors,
  qrFilled = false,
  disabled = false,
  onChange,
}: {
  values: CouplePixKeyFormValues;
  errors: CouplePixKeyFieldErrors;
  /** Quando preenchido via QR (RN03; 383), exibe a ajuda sobre corte em 25/15 e sem acentos. */
  qrFilled?: boolean;
  disabled?: boolean;
  onChange: (next: CouplePixKeyFormValues) => void;
}) {
  const { t } = useTranslation('gifts');

  return (
    <div className="kore-pix-key__fields">
      <FormField label={t('pixKey.fields.keyType')} hint={t('pixKey.fields.keyTypeHelp')}>
        {({ id, describedBy }) => (
          <Select
            id={id}
            aria-describedby={describedBy}
            value={values.keyType}
            disabled={disabled}
            onChange={(event) =>
              onChange({
                ...values,
                keyType: event.target.value as CouplePixKeyType,
              })
            }
          >
            {COUPLE_PIX_KEY_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`pixKey.fields.types.${type}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>

      {values.keyType === 'cpf' && <Alert tone="warning">{t('pixKey.fields.cpfWarning')}</Alert>}

      <FormField
        label={t('pixKey.fields.key')}
        {...(errors.key !== undefined && { hint: errors.key, hintTone: 'danger' as const })}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            value={values.key}
            disabled={disabled}
            autoComplete="off"
            onChange={(event) => onChange({ ...values, key: event.target.value })}
          />
        )}
      </FormField>

      <FormField
        label={t('pixKey.fields.holderName')}
        hint={errors.holderName ?? t('pixKey.fields.holderNameHelp')}
        hintTone={errors.holderName ? 'danger' : 'neutral'}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            value={values.holderName}
            maxLength={HOLDER_MAX_LENGTH}
            disabled={disabled}
            autoComplete="name"
            onChange={(event) => onChange({ ...values, holderName: event.target.value })}
          />
        )}
      </FormField>

      <FormField
        label={t('pixKey.fields.city')}
        {...(errors.city !== undefined && { hint: errors.city, hintTone: 'danger' as const })}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            value={values.city}
            maxLength={CITY_MAX_LENGTH}
            disabled={disabled}
            autoComplete="address-level2"
            onChange={(event) => onChange({ ...values, city: event.target.value })}
          />
        )}
      </FormField>

      {qrFilled && <p className="kore-pix-key__hint">{t('pixKey.fields.qrTruncatedHelp')}</p>}
    </div>
  );
}
