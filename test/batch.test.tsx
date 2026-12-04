import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  atom,
  RecoilRoot,
  useRecoilCallback,
  useRecoilValue,
  useSetRecoilState,
  type SetterOrUpdater,
} from '../src';

let seq = 0;
const uniqueKey = (name: string) => `${name}-${seq++}`;

// React 17 と同じく、React のイベント外の更新をまとめない描画方式で確かめる
const renderLegacy = (ui: React.ReactElement) => render(ui, { legacyRoot: true });

describe('React のイベント外からの更新', () => {
  it('useRecoilCallback で複数の値を更新しても、更新前と更新後の値が混ざった描画にならない', () => {
    const modeState = atom({ key: uniqueKey('mode'), default: 'pen' });
    const styleState = atom({ key: uniqueKey('style'), default: 'pen' });
    const rendered: string[] = [];
    let switchTool: () => void = () => {};

    const Viewer = () => {
      const mode = useRecoilValue(modeState);
      const style = useRecoilValue(styleState);
      rendered.push(`${mode}/${style}`);
      switchTool = useRecoilCallback(({ set }) => () => {
        set(modeState, 'rectangle');
        set(styleState, 'rectangle');
      });
      return null;
    };
    renderLegacy(
      <RecoilRoot>
        <Viewer />
      </RecoilRoot>,
    );

    rendered.length = 0;
    switchTool();

    expect(rendered).not.toContain('rectangle/pen');
    expect(rendered[rendered.length - 1]).toBe('rectangle/rectangle');
  });

  it('同じ値を複数箇所で読んでいても、更新前の値が残った描画にならない', () => {
    const modeState = atom({ key: uniqueKey('mode'), default: 'pen' });
    const rendered: string[] = [];
    let setMode: SetterOrUpdater<string> = () => {};

    const useMode = () => useRecoilValue(modeState);
    const Viewer = () => {
      const outer = useMode();
      const inner = useMode();
      rendered.push(`${outer}/${inner}`);
      setMode = useSetRecoilState(modeState);
      return null;
    };
    renderLegacy(
      <RecoilRoot>
        <Viewer />
      </RecoilRoot>,
    );

    rendered.length = 0;
    setMode('rectangle');

    expect(rendered).toEqual(['rectangle/rectangle']);
  });
});
