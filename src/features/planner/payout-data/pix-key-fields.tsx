import { Input, Select } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';
import { PIX_KEY_TYPES, type PixKeyType } from './pix-key';

export interface PixKeyValues {
  keyType: PixKeyType;
  key: string;
}

export const EMPTY_PIX_KEY: PixKeyValues = { keyType: 'cpf', key: '' };

/**
 * O Tipo de chave e a Chave (359(1)): o Select com CPF · CNPJ · E-mail · Celular · Aleatória
 * e o campo com o placeholder e a ajuda do Penpot 07. O erro fica na ajuda da Chave.
 */
export function PixKeyFields({
  values,
  onChange,
  error,
  showHelp = true,
  keyLabel,
}: {
  /** "Chave Pix" no cadastro (Penpot 07); "Chave" no Trocar chave Pix (Voz). */
  keyLabel: string;
  values: PixKeyValues;
  onChange: (values: PixKeyValues) => void;
  error: string | null;
  /** A ajuda "O repasse vai para esta chave." do cadastro; o Trocar chave Pix não a tem. */
  showHelp?: boolean;
}) {
  const { t } = useTranslation('planner');
  const hint = error ?? (showHelp ? t('payoutData.pixKey.help') : undefined);
  return (
    <>
      <FormField label={t('payoutData.pixKey.type')}>
        {({ id }) => (
          <Select
            id={id}
            value={values.keyType}
            onChange={(event) => onChange({ ...values, keyType: event.target.value as PixKeyType })}
          >
            {PIX_KEY_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`payoutData.pixKey.types.${type}`)}
              </option>
            ))}
          </Select>
        )}
      </FormField>
      <FormField
        label={keyLabel}
        {...(hint !== undefined && { hint })}
        hintTone={error ? 'danger' : 'neutral'}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            autoComplete="off"
            spellCheck={false}
            placeholder={t('payoutData.pixKey.placeholder')}
            value={values.key}
            onChange={(event) => onChange({ ...values, key: event.target.value })}
          />
        )}
      </FormField>
    </>
  );
}
