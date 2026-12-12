import { Input } from '@kore-io/design';
import { useTranslation } from 'react-i18next';
import { FormField } from '../../../shared/components/form-field';

const EMAIL_MAX = 254;

/** O Novo e-mail da troca de acesso, com o erro no próprio campo. */
export function NewEmailField({
  value,
  error,
  onChange,
}: {
  value: string;
  /** O texto do erro; nulo sem erro. */
  error: string | null;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation('admin');
  return (
    <FormField
      label={t('wedding.accessEmail.newEmail')}
      {...(error !== null && { hint: error, hintTone: 'danger' as const })}
    >
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          type="email"
          required
          autoComplete="off"
          maxLength={EMAIL_MAX}
          value={value}
          invalid={invalid}
          onChange={(event) => onChange(event.target.value)}
          {...(describedBy !== undefined && { 'aria-describedby': describedBy })}
        />
      )}
    </FormField>
  );
}
