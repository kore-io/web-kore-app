/**
 * As rotas que a API recusa com a exclusão da conta agendada (`x-frozen-during-account-deletion`
 * no OpenAPI) e a tela do web que trava cada uma. A fonte é a API (484(8)): o teste compara
 * esta lista com o `api/openapi.json`, e rota nova sem tela aqui quebra.
 */
export const FROZEN_ROUTES = {
  'post /v1/me/email-change': 'Minha conta: Receber código e Reenviar código',
  'post /v1/me/email-change/confirm': 'Minha conta: Trocar e-mail',
  'post /v1/me/data-export': 'Minha conta: Exportar (a tela chega no W6)',
  'post /v1/me/referrer/payouts': 'Comissões: Pedir repasse',
  'post /v1/me/referrer/pix-keys': 'Dados para receber: Salvar dados e Trocar chave',
  'post /v1/me/referrer/pix-keys/confirm': 'Dados para receber: link do e-mail',
  'post /v1/weddings/{weddingId}/access-invitations': 'Convites: enviar, reenviar e gerar link',
  'post /v1/weddings/{weddingId}/event-staff': 'Colaboradores: convidar a equipe',
  'post /v1/weddings/{weddingId}/event-staff/{id}/resend': 'Colaboradores: reenviar à equipe',
  'post /v1/weddings/{weddingId}/payments': 'Publicar e Data de saída: pagar',
  'post /v1/weddings/{weddingId}/pix-key': 'Chave Pix: Testar o QR e Trocar chave',
  'post /v1/weddings/{weddingId}/pix-key/holder': 'Chave Pix: Mudar o nome ou a cidade',
  'post /v1/weddings/{weddingId}/pix-key/confirm': 'Chave Pix: link do e-mail',
} as const;

/** As que a API recusa só quando o campo vai `true`; sem ele, a escrita passa. */
export const FROZEN_FIELDS = {
  'patch /v1/weddings/{weddingId}/site': 'pixKeyWarningConfirmed',
  'put /v1/weddings/{weddingId}/site/sections/{type}': 'pixKeyWarningConfirmed',
  'put /v1/weddings/{weddingId}/site/song-question': 'pixKeyWarningConfirmed',
} as const;
