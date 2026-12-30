// Deletes an account the same way the app does (lib/core/cloud_firebase.dart),
// over Firebase's REST API with the user's own sign-in.
const KEY = 'AIzaSyDwvfmCnWiAj3Aj9x98A9crJ30jbWA1mOs'; // Public by design; the rules protect the data.
const DB = 'projects/voucherwave-app/databases/(default)/documents';

export class Failure extends Error {
  constructor(code, status) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export function client({ auth = 'https://identitytoolkit.googleapis.com', store = 'https://firestore.googleapis.com' } = {}) {
  let token, uid;

  async function call(url, body) {
    let res;
    try {
      res = await fetch(url, {
        method: body ? 'POST' : 'GET',
        headers: { 'content-type': 'application/json', ...(token && url.startsWith(store) && { authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body),
      });
    } catch {
      throw new Failure('NETWORK', 0);
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    throw new Failure(String(data.error?.message ?? data.error?.status ?? res.status).split(' ')[0], res.status);
  }
  const account = (action, body) => call(`${auth}/v1/accounts:${action}?key=${KEY}`, body);

  async function read(path) {
    try {
      return (await call(`${store}/v1/${DB}/${path}`)).fields ?? {};
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }
  const page = async (path, size) => (await call(`${store}/v1/${DB}/${path}?pageSize=${size}`)).documents?.map((d) => d.name) ?? [];
  const remove = (names) => call(`${store}/v1/${DB}:commit`, { writes: names.map((n) => ({ delete: n })) });
  const removeOne = (path) => remove([`${DB}/${path}`]);
  async function empty(path) {
    for (let names; (names = await page(path, 300)).length;) await remove(names);
  }
  // The first 300; callers repeat until nothing is left.
  const ids = async (path) => (await page(path, 300)).map((n) => n.split('/').pop());

  return {
    async signIn(email, password) {
      token = undefined;
      const a = await account('signInWithPassword', { email, password, returnSecureToken: true });
      token = a.idToken;
      uid = a.localId;
    },
    sendReset: (email) => account('sendOobCode', { requestType: 'PASSWORD_RESET', email }),

    /** What the account belongs to, to show before anything is deleted. */
    async look() {
      const biz = (await read(`users/${uid}`))?.biz?.stringValue;
      if (!biz || !(await read(`businesses/${biz}/members/${uid}`))) return { biz: null };
      const b = await read(`businesses/${biz}`);
      return { biz, name: b?.name?.stringValue ?? '', founder: b?.ownerUid?.stringValue === uid };
    },

    async removeAll({ biz, founder }) {
      if (biz) {
        const b = `businesses/${biz}`;
        if (founder) {
          for (let list; (list = await ids(`${b}/routers`)).length;) {
            for (const r of list) {
              await empty(`${b}/routers/${r}/vouchers`);
              await removeOne(`${b}/routers/${r}`);
              await empty(`${b}/routers/${r}/vouchers`); // Written by a phone meanwhile.
            }
          }
          for (let list; (list = (await ids(`${b}/members`)).filter((m) => m !== uid)).length;) {
            for (const m of list) {
              await empty(`${b}/members/${m}/devices`);
              await removeOne(`${b}/members/${m}`);
            }
          }
        }
        await empty(`${b}/members/${uid}/devices`);
        if (founder) await removeOne(b);
        await removeOne(`${b}/members/${uid}`);
      }
      await removeOne(`users/${uid}`);
      await account('delete', { idToken: token });
    },
  };
}
