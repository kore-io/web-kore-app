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
});
