import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useRequestLock } from './use-request-lock';

describe('a trava de um pedido por clique (430)', () => {
  it('com a trava presa, o segundo pedido não sai; solta, sai', () => {
    const { result, rerender } = renderHook(() => useRequestLock());
    const send = vi.fn();
    result.current.run(send);
    result.current.run(send);
    expect(send).toHaveBeenCalledTimes(1);
    // A trava é a mesma depois do redesenho.
    rerender();
    result.current.run(send);
    expect(send).toHaveBeenCalledTimes(1);
    result.current.release();
    result.current.run(send);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('se o envio estoura, a trava se solta', () => {
    const { result } = renderHook(() => useRequestLock());
    expect(() =>
      result.current.run(() => {
        throw new Error('x');
      }),
    ).toThrow('x');
    const send = vi.fn();
    result.current.run(send);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('o envio que se espera prende até acabar, mesmo falhando', async () => {
    const { result } = renderHook(() => useRequestLock());
    let fail: (error: Error) => void = () => {};
    const task = vi.fn(() => new Promise<string>((_, reject) => (fail = reject)));
    const first = result.current.hold(task);
    await expect(result.current.hold(task)).resolves.toBeUndefined();
    expect(task).toHaveBeenCalledTimes(1);
    fail(new Error('x'));
    await expect(first).rejects.toThrow('x');
    await expect(result.current.hold(async () => 'ok')).resolves.toBe('ok');
  });
});
