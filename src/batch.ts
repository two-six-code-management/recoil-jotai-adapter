import { unstable_batchedUpdates } from 'react-dom';

/**
 * Recoilと同様に、値の更新による再描画を1回にまとめる。
 * React17はReactのイベント外(タイマー・ソケット等)の更新をまとめないため、
 * 同じコンポーネント内で更新済みの値と更新前の値が混ざった描画が起きる。
 * React18以降のcreateRootでは自動でまとまるため実質何もしない(legacy rootではまとめる)。
 *
 * Recoil(0.7.7)も同じAPIでまとめている。
 * - batchUpdatesの実体: https://github.com/facebookexperimental/Recoil/blob/0.7.7/packages/recoil/core/Recoil_Batching.js#L25-L56
 * - useRecoilCallbackのコールバック全体を包む: https://github.com/facebookexperimental/Recoil/blob/0.7.7/packages/recoil/hooks/Recoil_useRecoilCallback.js#L55-L101
 * - setterは包まず、Batcherコンポーネント経由で購読先へまとめて通知する: https://github.com/facebookexperimental/Recoil/blob/0.7.7/packages/recoil/core/Recoil_RecoilRoot.js#L253-L286
 *   jotaiは購読先へ個別に通知するため、本アダプタではsetterも包む。
 */
export const batchUpdates = <R>(callback: () => R): R => unstable_batchedUpdates(callback);
