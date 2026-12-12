import { describe, expect, it } from 'vitest';
import { isValidCnpj, isValidCpf, looksLikePixKey } from './looks-like-pix-key';

describe('looksLikePixKey (Agradecimento RN11; 484(6), T4 e T5)', () => {
  it.each([
    ['CPF com pontuação', 'Pix: 529.982.247-25'],
    ['CPF só com números', 'pix 52998224725 obrigado'],
    ['CNPJ com pontuação', 'Chave 11.222.333/0001-81'],
    ['CNPJ só com números', '11222333000181'],
    ['CNPJ de letras e números', 'Chave: 12.ABC.345/01DE-35'],
    ['celular com DDD e parênteses', 'Mandem para (19) 99876-4521'],
    ['celular só com números', '19998764521'],
    ['celular com +55', '+55 19 99876-4521'],
    ['celular com 55 e sem espaços', '5519998764521'],
    ['celular com o 0 do DDD', '019 99876-4521'],
    ['e-mail', 'Escrevam para ana.silva+pix@exemplo.com.br'],
    ['chave aleatória com hífens', 'chave 123e4567-e89b-42d3-a456-426614174000'],
    ['chave aleatória sem hífens', '123E4567E89B42D3A456426614174000'],
  ])('acha: %s', (_name, text) => {
    expect(looksLikePixKey(text)).toBe(true);
  });

  it.each([
    ['texto comum', 'Que bom ter vocês com a gente neste dia tão especial!'],
    ['vazio', ''],
    ['data', 'O casamento é em 12/10/2027, às 16h.'],
    ['data com hífen', 'Dia 2027-10-12.'],
    ['CEP', 'Rua das Flores, 120, CEP 01310-100.'],
    ['telefone fixo', 'Ligue para (19) 3456-7890.'],
    ['telefone fixo só com números', '1934567890'],
    ['valor', 'Cada convite custa R$ 1.500,00.'],
    ['ano', 'Desde 2019.'],
    ['CPF com dígito errado', '529.982.247-26'],
    ['CPF com todos os dígitos iguais', '111.111.111-11'],
    ['CNPJ com dígito errado', '11.222.333/0001-82'],
    ['11 dígitos que não são celular nem CPF', '12345678900'],
    ['arroba sem endereço', 'Sigam @casamentoanaeleo no Instagram'],
    ['número pequeno', 'Mesa 12, 4 convidados'],
  ])('não acha: %s', (_name, text) => {
    expect(looksLikePixKey(text)).toBe(false);
  });

  it('acha a chave no meio de um texto com várias linhas', () => {
    expect(looksLikePixKey('Obrigado!\nPresentes:\n(19) 99876-4521\nBeijos')).toBe(true);
  });

  it('confere o dígito verificador do CPF e do CNPJ', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('529.982.247-24')).toBe(false);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-80')).toBe(false);
  });
});
