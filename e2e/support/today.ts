/**
 * O dia de hoje no fuso dos casamentos do E2E, para gravar datas relativas no banco. O
 * current_date do Postgres é UTC: das 21h à meia-noite de Brasília ele já é o dia seguinte,
 * e o app e a API, que contam no fuso do casamento, viam um dia de diferença.
 */
export const TODAY_SQL = "(now() at time zone 'America/Sao_Paulo')::date";
