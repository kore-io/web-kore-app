import { Alert, Button, Input, PageHeader, Spinner, useToast } from '@kore-io/design';
import { useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useAreaPaths } from '../../../app/area';
import { usePaymentsControllerBillingV1 } from '../../../shared/api/generated/billing/billing';
import { getMeControllerMeV1QueryKey } from '../../../shared/api/generated/me/me';
import type { PendingPaymentDto } from '../../../shared/api/generated/model';
import { LoadErrorNotice } from '../../../shared/components/load-error';
import { Panel } from '../../../shared/components/panel';
import { dayMonthTimeIn, oneDot, shortDayMonth } from '../../../shared/date-texts';
import { formatCents } from '../../../shared/money';
import { useActiveWedding } from '../../guests/hooks/use-active-wedding';
import type { PublishLocationState } from '../publish/publish-page';
import { CONFIRM_POLL_MS } from '../publish/use-publish-payment';
import { useMembership } from '../../guests/hooks/use-membership';
import { isUnderReview, isWithoutCode } from './pending-pix';
import { ReturnedPixAlert } from './returned-pix-alert';

/**
 * Pagar com Pix (`…/cobranca/pix`; Publicar e pagar RN03, RN07, RN11 e RN13; Penpot 21, A3
 * "Pix aguardando" e "Pix vencido"). O copia e cola e a validade vêm do `pendingPayment` do
 * GET …/billing, que a tela consulta a cada 5 s até a confirmação (316(4)). O QR é desenhado
 * no navegador a partir do copia e cola (316(5)). O site só vai ao ar na confirmação (RN04).
 * Com o Pix em análise no banco ou ainda sem código, nada aqui cria outra cobrança (516(2)).
 */
export function PixPage() {
  const { weddingId, role } = useActiveWedding();
  const paths = useAreaPaths();
  if (!weddingId) return null;
  // Só o casal paga: a colaboradora fica no Publicar, na versão dela (decisão 323).
  if (role !== 'owner') return <Navigate to={paths.billingPublish} replace />;
  return <Pix weddingId={weddingId} />;
}

/** O pendente de Pix, da publicação ou da extensão (E11). */
function pixPending(pending: PendingPaymentDto | null | undefined) {
  return pending?.method === 'pix' ? pending : null;
}

/** O que o painel mostra, na ordem do contrato (516): a análise vem antes de tudo. */
type PixState = 'underReview' | 'withoutCode' | 'returned' | 'notGenerated' | 'expired' | 'waiting';

function pixState({
  pending,
  shown,
  returned,
  now,
}: {
  pending: PendingPaymentDto | null;
  /** O último pendente que a tela mostrou. */
  shown: PendingPaymentDto | null;
  returned: boolean;
  now: Date;
}): PixState {
  if (isUnderReview(pending)) return 'underReview';
  if (isWithoutCode(pending)) return 'withoutCode';
  if (returned) return 'returned';
  // Sumiu enquanto a tela esperava o código: ele não chegou a existir, não venceu (519(1)).
  if (!pending && isWithoutCode(shown)) return 'notGenerated';
  // O pendente que some sem o devolvido: a reconciliação o cancelou (RN11).
  if (!pending || (pending.dueAt !== null && new Date(pending.dueAt) <= now)) return 'expired';
  return 'waiting';
}

function Pix({ weddingId }: { weddingId: string }) {
  const { t } = useTranslation('billing');
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const paths = useAreaPaths();
  const location = useLocation();
  const { endDate, kind: fromKind } = (location.state ?? {}) as PublishLocationState;
  const timezone = useMembership({ weddingId })?.timezone ?? null;
  const billing = usePaymentsControllerBillingV1(weddingId, {
    query: { refetchInterval: CONFIRM_POLL_MS },
  });
  // O último pendente que a tela mostrou: quando some, ainda diz o valor, a data e o tipo.
  const [shown, setShown] = useState<PendingPaymentDto | null>(null);
  const pending = pixPending(billing.data?.pendingPayment);
  // A resposta igual mantém o mesmo objeto (o TanStack Query compartilha a estrutura).
  if (pending && pending !== shown) setShown(pending);
  // O devolvido nunca vem junto do pendente (516(2)).
  const returned = pending ? null : (billing.data?.returnedPix ?? null);
  // A publicação termina com o site no ar; a extensão, com o pagamento pago (E11).
  const kind = pending?.kind ?? returned?.kind ?? shown?.kind ?? fromKind ?? 'publication';
  const extension = kind === 'extension';
  const paid =
    shown !== null &&
    billing.data?.payments?.some(
      (item) => item.id === shown.paymentId && item.status === 'paid',
    ) === true;
  // O billing do cache pode ser de antes do POST: sem um pendente já visto, só o de agora vale.
  const fresh = shown !== null || billing.isFetchedAfterMount;
  const published =
    fresh && !pending && (paid || (!extension && billing.data?.status === 'published'));
  // Só festeja o Pix que esta tela acompanhou: quem abre o endereço com o site já no ar não
  // acabou de pagar, nem quem ganhou a cortesia.
  const followed =
    (shown !== null || fromKind === 'publication') &&
    billing.data?.publicationSource !== 'courtesy';

  // No dueAt, a tela vira o vencido na hora, sem esperar o pendente mudar (sugestão do Crivo
  // no E4): um temporizador até lá refaz o render. Cada consulta do polling também confere
  // (a resposta igual não redesenha sozinha), para o vencido não depender só do temporizador.
  const [, setTick] = useState(0);
  const dueAt = shown?.dueAt ?? null;
  const checkedAt = billing.dataUpdatedAt;
  useEffect(() => {
    if (dueAt === null) return;
    const wait = new Date(dueAt).getTime() - Date.now();
    const timer = setTimeout(() => setTick((tick) => tick + 1), Math.max(wait, 0) + 100);
    return () => clearTimeout(timer);
  }, [dueAt, checkedAt]);

  const done = useRef(false);
  useEffect(() => {
    if (!published || done.current) return;
    done.current = true;
    void queryClient.invalidateQueries({ queryKey: getMeControllerMeV1QueryKey() });
    if (extension) {
      // "O site fica no ar até {nova data}." e Pagamentos (Data de saída RN04).
      const day = billing.data?.endDate;
      showToast({
        tone: 'success',
        message: oneDot(
          t('endDate.toast.until', { date: day ? shortDayMonth({ day, now: new Date() }) : '' }),
        ),
      });
      void navigate(paths.billing);
      return;
    }
    if (followed) showToast({ tone: 'success', message: t('publish.toast.confirmed') });
    void navigate(paths.dashboard);
  }, [
    published,
    followed,
    extension,
    billing.data?.endDate,
    queryClient,
    showToast,
    t,
    navigate,
    paths,
  ]);

  if (billing.isError) return <LoadErrorNotice onRetry={() => void billing.refetch()} />;
  if (!billing.data || published || !fresh) {
    return (
      <div className="kore-pix__loading">
        <Spinner label={t('pix.loading')} />
      </div>
    );
  }
  // Sem pendente que a tela tenha mostrado: não há Pix para pagar; o Publicar ou a data.
  const back = extension ? paths.billingEndDate : paths.billingPublish;
  const payment = returned ?? shown;
  if (!payment) return <Navigate to={back} replace />;

  const now = new Date();
  const state = pixState({ pending, shown, returned: returned !== null, now });
  const canPayAgain = state === 'returned' || state === 'notGenerated' || state === 'expired';
  /** Volta ao Publicar (ou à data, na extensão) preenchido, com a cotação nova (324). */
  const backToPublish = (method: 'pix' | 'card') => {
    const publishState: PublishLocationState = {
      method,
      // A data do pendente (o billing traz desde o #213; 324(3)); a da navegação, se faltar.
      ...((payment.endDate ?? endDate) !== undefined && { endDate: payment.endDate ?? endDate }),
      // Troca o pendente que o servidor ainda tem (RN07); o já cancelado não precisa.
      ...(pending && { replacesPaymentId: pending.paymentId }),
    };
    void navigate(back, { state: publishState });
  };

  return (
    <div className="kore-pix">
      <PageHeader title={t('pix.title')} />
      <Panel gap="md" className="kore-pix__panel">
        <p className="kore-pix__amount">{formatCents({ cents: payment.amountCents })}</p>
        <PixAnnouncement state={state} extension={extension} />
        {state === 'underReview' && (
          <Alert tone="info" title={t('pix.underReview.title')}>
            {t(extension ? 'pix.underReview.textExtension' : 'pix.underReview.text')}
          </Alert>
        )}
        {state === 'withoutCode' && (
          <div className="kore-pix__waiting">
            <Spinner label={t('pix.noCode')} />
            <span aria-hidden="true">{t('pix.noCode')}</span>
          </div>
        )}
        {state === 'returned' && <ReturnedPixAlert role="alert" />}
        {state === 'notGenerated' && (
          <Alert tone="danger" role="alert" title={t('pix.notGenerated')} />
        )}
        {state === 'expired' && <Alert tone="danger" role="alert" title={t('pix.expired')} />}
        {state === 'waiting' && pending && (
          <PixCode pending={pending} timezone={timezone} now={now} extension={extension} />
        )}
        {canPayAgain && (
          <Button className="kore-pix__new" onClick={() => backToPublish('pix')}>
            {t('pix.newPix')}
          </Button>
        )}
        {(canPayAgain || state === 'waiting') && (
          <Button variant="ghost" className="kore-pix__card" onClick={() => backToPublish('card')}>
            {t('pix.payWithCard')}
          </Button>
        )}
      </Panel>
    </div>
  );
}

/**
 * O estado muda sozinho, pela consulta de 5 s: a região, sempre montada, anuncia a análise e o
 * código que chegou. O devolvido, o não gerado e o vencido já se anunciam (`role="alert"`), e a espera do
 * código também (o Spinner). O estado com que a tela abriu não é anunciado.
 */
function PixAnnouncement({ state, extension }: { state: PixState; extension: boolean }) {
  const { t } = useTranslation('billing');
  const [opening, setOpening] = useState<PixState | null>(state);
  if (opening !== null && opening !== state) setOpening(null);
  const text =
    state === 'underReview'
      ? `${t('pix.underReview.title')}. ${t(extension ? 'pix.underReview.textExtension' : 'pix.underReview.text')}`
      : state === 'waiting'
        ? t('pix.instruction')
        : '';
  return (
    <p aria-live="polite" className="kore-pix__announcement">
      {opening === null && text}
    </p>
  );
}

/** O QR, o copia e cola com o Copiar código, a espera e a validade (Penpot "Pix aguardando"). */
function PixCode({
  pending,
  timezone,
  now,
  extension,
}: {
  pending: PendingPaymentDto;
  timezone: string | null;
  now: Date;
  /** Na extensão, "A nova data vale assim que o pagamento for confirmado." (A6). */
  extension: boolean;
}) {
  const { t } = useTranslation('billing');
  const { showToast } = useToast();
  const instructionId = useId();
  const codeRef = useRef<HTMLInputElement>(null);
  const code = pending.pixCopyPaste ?? '';
  return (
    <>
      <p id={instructionId} className="kore-pix__instruction">
        {t('pix.instruction')}
      </p>
      <PixQr code={code} label={t('pix.qrAlt')} />
      <div className="kore-pix__copy">
        <Input
          ref={codeRef}
          readOnly
          value={code}
          aria-labelledby={instructionId}
          className="kore-pix__code"
          onFocus={(event) => event.target.select()}
        />
        <Button
          variant="secondary"
          onClick={() => {
            void navigator.clipboard.writeText(code).then(
              () => showToast({ tone: 'success', message: t('pix.copied') }),
              // A área de transferência negada: o código fica selecionado no campo, para copiar
              // à mão (sugestão do Crivo no E4).
              () => {
                codeRef.current?.focus();
                codeRef.current?.select();
              },
            );
          }}
        >
          {t('pix.copy')}
        </Button>
      </div>
      <div className="kore-pix__waiting">
        <Spinner label={t('pix.waiting')} />
        <span aria-hidden="true">{t('pix.waiting')}</span>
      </div>
      {pending.dueAt !== null && (
        <p className="kore-pix__caption">
          {t('pix.dueAt', { date: dayMonthTimeIn({ at: pending.dueAt, timezone, now }) })}
        </p>
      )}
      <p className="kore-pix__caption">{extension ? t('pix.effectExtension') : t('pix.effect')}</p>
    </>
  );
}

/** O QR Code do copia e cola, desenhado no navegador (316(5)); nenhuma imagem é guardada. */
function PixQr({ code, label }: { code: string; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const current = useRef(code);
  useEffect(() => {
    current.current = code;
    if (!code) return;
    // Import estático: o import() desta dependência CJS dá 504 (Outdated Optimize Dep) no
    // Vite de dev e o QR some (sugestão do Crivo no E4, avaliada e não seguida).
    void QRCode.toDataURL(code, { margin: 1, width: 400 })
      .then((url) => {
        if (current.current === code) setSrc(url);
      })
      // Sem o QR (o módulo não carregou), a tela segue pelo copia e cola.
      .catch(() => setSrc(null));
  }, [code]);
  return (
    <div className="kore-pix__qr">
      {src !== null && <img src={src} alt={label} className="kore-pix__qr-image" />}
    </div>
  );
}
