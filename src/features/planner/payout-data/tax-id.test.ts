import { describe, expect, it } from 'vitest';
import { formatTaxId, maskedTaxIdType, taxIdBody, taxIdTypeOf } from './tax-id';

/* O CPF ou CNPJ dos Dados para receber (Repasse RN02; contrato do PUT tax-id). */

describe('formatTaxId: a máscara enquanto digita', () => {
  it.each([
    ['529', '529'],
    ['5299', '529.9'],
    ['5299822', '529.982.2'],
    ['52998224725', '529.982.247-25'],
    ['529.982.247-25', '529.982.247-25'],
    ['112223330001', '11.222.333/0001'],
    ['11222333000181', '11.222.333/0001-81'],
    ['12abc34501de35', '12.ABC.345/01DE-35'],
    ['11.222.333/0001-8199', '11.222.333/0001-81'],
  ])('"%s" vira "%s"', (value, expected) => {
    expect(formatTaxId({ value })).toBe(expected);
  });

  it('CPF até 11 dígitos; com letra ou mais, CNPJ', () => {
    expect(taxIdTypeOf({ value: '529.982.247-25' })).toBe('cpf');
    expect(taxIdTypeOf({ value: '12A' })).toBe('cnpj');
    expect(taxIdTypeOf({ value: '112223330001' })).toBe('cnpj');
  });
});

describe('taxIdBody: o corpo do PUT, só com o número válido', () => {
  it('o CPF e o CNPJ válidos, sem a pontuação', () => {
    expect(taxIdBody({ value: '529.982.247-25' })).toEqual({
      taxIdType: 'cpf',
      taxId: '52998224725',
    });
    expect(taxIdBody({ value: '11.222.333/0001-81' })).toEqual({
      taxIdType: 'cnpj',
      taxId: '11222333000181',
    });
  });

  it('o CNPJ alfanumérico (o exemplo da Receita)', () => {
    expect(taxIdBody({ value: '12.ABC.345/01DE-35' })).toEqual({
      taxIdType: 'cnpj',
      taxId: '12ABC34501DE35',
    });
  });

  it.each([
    ['vazio', ''],
    ['incompleto', '529.982.247'],
    ['verificador errado', '529.982.247-24'],
    ['repetido', '111.111.111-11'],
    ['CNPJ com verificador errado', '11.222.333/0001-82'],
    ['CNPJ repetido', '00.000.000/0000-00'],
  ])('%s: nulo', (_name, value) => {
    expect(taxIdBody({ value })).toBeNull();
  });
});

it('maskedTaxIdType: o tipo pela máscara da API', () => {
  expect(maskedTaxIdType({ masked: '***.982.247-**' })).toBe('cpf');
  expect(maskedTaxIdType({ masked: '**.222.333/0001-**' })).toBe('cnpj');
});
