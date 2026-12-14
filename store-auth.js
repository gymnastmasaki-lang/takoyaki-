// store-auth.js — 店舗スタッフのログイン（Firebase Auth）の共通部品
//
// 使い方（各ページの module スクリプトで）:
//   import * as StoreAuth from './store-auth.js?v=1';
//   window.StoreAuth = StoreAuth;
//
// ログイン:   const { storeId } = await StoreAuth.storeLogin(auth, 店舗名, パスワード);
// 確認:       const ses = await StoreAuth.currentStoreSession(auth);   // 未ログインなら null
// ログアウト: await StoreAuth.storeLogout(auth);
//
// 店舗アカウントは manage-store-accounts.mjs で作る（内部ID = 店舗IDのUTF-8 16進 + @pos.invalid、
// カスタムクレーム storeId = Firestore の店舗ID）。
import {
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';

// 店舗ID（日本語可）→ 内部のメール形式。manage-store-accounts.mjs と同じ式
export function storeEmail(storeName) {
  const bytes = new TextEncoder().encode(String(storeName).trim());
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  return 's-' + hex + '@pos.invalid';
}

// Firebase のエラーを、画面に出す日本語のメッセージにする
function toMessage(e) {
  switch (e && e.code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return '店舗名またはパスワードが正しくありません';
    case 'auth/user-disabled':
      return 'この店舗は無効化されています';
    case 'auth/too-many-requests':
      return '試行回数が多すぎます。しばらく待ってからやり直してください';
    case 'auth/network-request-failed':
      return 'ネットワークに接続できません。接続を確認してください';
    default:
      return 'ログインに失敗しました（' + ((e && e.code) || (e && e.message) || '不明') + '）';
  }
}

function fail(message, code) {
  const err = new Error(message);
  err.userMessage = message;
  err.code = code;
  return err;
}

// 保存済みのログインの読み込みが終わるまで待つ（誰もいなければ null）
export function waitForAuthInit(auth) {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user);
    });
  });
}

// 店舗名とパスワードでログインし、店舗ID（クレーム）を返す
export async function storeLogin(auth, storeName, password) {
  let cred;
  try {
    cred = await signInWithEmailAndPassword(auth, storeEmail(storeName), password);
  } catch (e) {
    throw fail(toMessage(e), e && e.code);
  }
  // 最新のクレームを取り直す
  const tok = await cred.user.getIdTokenResult(true);
  const storeId = tok.claims && tok.claims.storeId;
  if (!storeId) {
    await signOut(auth);
    throw fail('この店舗は、まだこの方式でログインできません。管理者にお問い合わせください', 'no-store-claim');
  }
  return { user: cred.user, storeId };
}

// いまログインしている店舗（なければ null）
export async function currentStoreSession(auth) {
  const user = auth.currentUser || (await waitForAuthInit(auth));
  if (!user) return null;
  const tok = await user.getIdTokenResult();
  const storeId = tok.claims && tok.claims.storeId;
  return storeId ? { user, storeId } : null;
}

export async function storeLogout(auth) {
  await signOut(auth);
}
