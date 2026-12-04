import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Component, ReactNode, Suspense } from 'react';
import { describe, expect, it } from 'vitest';
import {
  atom,
  RecoilRoot,
  selector,
  useRecoilRefresher_UNSTABLE,
  useRecoilState,
  useRecoilValue,
  useSetRecoilState,
} from '../src';

let seq = 0;
const uniqueKey = (name: string) => `${name}-${seq++}`;

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class ErrorBoundary extends Component<{ children: ReactNode }, { message: string | null }> {
  state = { message: null };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    return this.state.message !== null ? (
      <span data-testid="error">{this.state.message}</span>
    ) : (
      this.props.children
    );
  }
}

const renderInRoot = (children: ReactNode) =>
  render(
    <RecoilRoot>
      <ErrorBoundary>
        <Suspense fallback={<span>loading</span>}>{children}</Suspense>
      </ErrorBoundary>
    </RecoilRoot>,
  );

describe('非同期の依存', () => {
  it('同期 selector から非同期 selector を get すると解決済みの値を受け取れる', async () => {
    const userState = selector<{ name: string }>({
      key: uniqueKey('user'),
      get: async () => {
        await delay(10);
        return { name: 'taro' };
      },
    });
    const greetingState = selector<string>({
      key: uniqueKey('greeting'),
      get: ({ get }) => `hello ${get(userState).name}`,
    });

    const Viewer = () => <span data-testid="value">{useRecoilValue(greetingState)}</span>;
    renderInRoot(<Viewer />);

    expect((await screen.findByTestId('value')).textContent).toBe('hello taro');
  });

  it('async な get の中で await 後に別の値を get できる', async () => {
    const suffixState = atom<string>({ key: uniqueKey('suffix'), default: '!' });
    const asyncState = selector<string>({
      key: uniqueKey('async'),
      get: async ({ get }) => {
        await delay(10);
        return `done${get(suffixState)}`;
      },
    });

    const Viewer = () => <span data-testid="value">{useRecoilValue(asyncState)}</span>;
    renderInRoot(<Viewer />);

    expect((await screen.findByTestId('value')).textContent).toBe('done!');
  });

  it('非同期の依存が reject した場合はエラーとして伝播する', async () => {
    const failingState = selector<string>({
      key: uniqueKey('failing'),
      get: async () => {
        await delay(10);
        throw new Error('failed');
      },
    });
    const dependentState = selector<string>({
      key: uniqueKey('dependent'),
      get: ({ get }) => get(failingState).toUpperCase(),
    });

    const Viewer = () => <span>{useRecoilValue(dependentState)}</span>;
    renderInRoot(<Viewer />);

    expect((await screen.findByTestId('error')).textContent).toBe('failed');
  });

  it('非同期の値に依存する selector を default にした atom は、解決するまでサスペンドしてから値を返す', async () => {
    const sourceState = atom<number[]>({
      key: uniqueKey('source'),
      default: (async () => {
        await delay(10);
        return [1, 2];
      })(),
    });
    const derivedState = atom<number[]>({
      key: uniqueKey('derived'),
      default: selector({
        key: uniqueKey('derivedDefault'),
        get: ({ get }) => get(sourceState).map((n) => n * 10),
      }),
    });

    const Viewer = () => {
      const [values, setValues] = useRecoilState(derivedState);
      return (
        <button type="button" data-testid="value" onClick={() => setValues((prev) => [...prev, 30])}>
          {values.join(',')}
        </button>
      );
    };
    renderInRoot(<Viewer />);

    const button = await screen.findByTestId('value');
    expect(button.textContent).toBe('10,20');

    fireEvent.click(button);
    expect(screen.getByTestId('value').textContent).toBe('10,20,30');
  });

  it('非同期の依存を refresh し続けても、default selector の atom は最後の値で解決する', async () => {
    let fetchCount = 0;
    const sourceState = selector<number>({
      key: uniqueKey('source'),
      get: async () => {
        fetchCount += 1;
        const count = fetchCount;
        await delay(10);
        return count;
      },
    });
    const derivedState = atom<number>({
      key: uniqueKey('derived'),
      default: selector({
        key: uniqueKey('derivedDefault'),
        get: ({ get }) => get(sourceState) * 10,
      }),
    });

    let refresh: () => void = () => {};
    const Refresher = () => {
      refresh = useRecoilRefresher_UNSTABLE(sourceState);
      return null;
    };
    const Viewer = () => <span data-testid="value">{useRecoilValue(derivedState)}</span>;
    renderInRoot(
      <>
        <Refresher />
        <Viewer />
      </>,
    );
    await screen.findByTestId('value');

    // 前の取得が終わる前に次の refresh を重ねる
    for (let i = 0; i < 3; i += 1) {
      act(() => refresh());
      await delay(5);
    }

    await waitFor(() => expect(screen.getByTestId('value').textContent).toBe(String(fetchCount * 10)));
  });

  it('非同期の値を持つ selector に updater 関数で書き込むと、解決済みの値が渡る', async () => {
    const storeState = atom<number[]>({ key: uniqueKey('store'), default: [] });
    const listState = selector<number[]>({
      key: uniqueKey('list'),
      get: async ({ get }) => {
        await delay(10);
        return [1, 2, ...get(storeState)];
      },
      set: ({ set }, newValue) => set(storeState, (newValue as number[]).slice(2)),
    });

    const Viewer = () => {
      const [values, setValues] = useRecoilState(listState);
      return (
        <button type="button" data-testid="value" onClick={() => setValues((prev) => [...prev, 3])}>
          {values.join(',')}
        </button>
      );
    };
    renderInRoot(<Viewer />);
    fireEvent.click(await screen.findByTestId('value'));

    expect((await screen.findByText('1,2,3')).textContent).toBe('1,2,3');
  });

  it('値が解決する前に updater 関数で更新すると、Recoil と同様に例外になる', () => {
    const listState = atom<number[]>({
      key: uniqueKey('list'),
      default: (async () => {
        await delay(10);
        return [1, 2];
      })(),
    });
    let setList: ReturnType<typeof useSetRecoilState<number[]>> = () => {};
    const Writer = () => {
      setList = useSetRecoilState(listState);
      return null;
    };
    renderInRoot(<Writer />);

    expect(() => setList((prev) => [...prev, 3])).toThrow(/before its value resolves/);
  });

  it('selector の set の中で解決前の非同期の値を get すると、原因が分かる Error になる', () => {
    const sourceState = atom<number[]>({
      key: uniqueKey('source'),
      default: (async () => {
        await delay(10);
        return [1, 2];
      })(),
    });
    const storeState = atom<number[]>({ key: uniqueKey('store'), default: [] });
    const appendState = selector<number>({
      key: uniqueKey('append'),
      get: () => 0,
      set: ({ get, set }, newValue) => set(storeState, [...get(sourceState), newValue as number]),
    });
    let append: ReturnType<typeof useSetRecoilState<number>> = () => {};
    const Writer = () => {
      append = useSetRecoilState(appendState);
      return null;
    };
    renderInRoot(<Writer />);

    expect(() => append(3)).toThrow(Error);
    expect(() => append(3)).toThrow(/before its value resolves/);
  });
});
