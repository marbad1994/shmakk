import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clampSplit, editorPlaceOf, useDesign } from './design';

describe('design store', () => {
  it('only docks when that is what was saved', () => {
    expect(editorPlaceOf('dock')).toBe('dock');
    expect(editorPlaceOf('float')).toBe('float');
  });

  it('falls back to the popup for nothing, garbage or an older value', () => {
    for (const raw of [null, undefined, '', 'Dock', 'side', '{}']) expect(editorPlaceOf(raw)).toBe('float');
  });

  it('keeps the preview usable when the chat column is dragged wide', () => {
    expect(clampSplit(10_000, 1200)).toBe(880);
    expect(clampSplit(10, 1200)).toBe(300);
  });
});

describe('design store insert', () => {
  beforeEach(() => {
    useDesign.setState({ insert: null });
  });

  it('requestInsert without options still records the markup', () => {
    useDesign.getState().requestInsert('<div>plain</div>');
    const insert = useDesign.getState().insert;
    expect(insert).not.toBeNull();
    expect(insert?.html).toBe('<div>plain</div>');
    expect(insert?.componentId).toBeNull();
    expect(insert?.nonce).toBeTypeOf('number');
  });

  it('requestInsert stamps the component id on the pending insert', () => {
    useDesign.getState().requestInsert('<div>card</div>', { componentId: 'mine-card' });
    expect(useDesign.getState().insert?.componentId).toBe('mine-card');
    expect(useDesign.getState().insert?.html).toBe('<div>card</div>');
  });

  it('the component id is optional and defaults to null', () => {
    useDesign.getState().requestInsert('<div>x</div>', {});
    expect(useDesign.getState().insert?.componentId).toBeNull();
    useDesign.getState().requestInsert('<div>y</div>', { componentId: null });
    expect(useDesign.getState().insert?.componentId).toBeNull();
  });

  it('nonce is stamped from the clock so each insert is distinguishable', () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValueOnce(1000).mockReturnValueOnce(2000);
    useDesign.getState().requestInsert('<div>a</div>');
    expect(useDesign.getState().insert?.nonce).toBe(1000);
    useDesign.getState().requestInsert('<div>b</div>');
    expect(useDesign.getState().insert?.nonce).toBe(2000);
    now.mockRestore();
  });

  it('clearInsert clears the pending insert', () => {
    useDesign.getState().requestInsert('<div>x</div>', { componentId: 'mine-x' });
    useDesign.getState().clearInsert();
    expect(useDesign.getState().insert).toBeNull();
  });
});
